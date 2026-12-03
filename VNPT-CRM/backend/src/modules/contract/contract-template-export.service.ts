import fs from "node:fs";
import path from "node:path";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import { query } from "../../database/db.js";
import { ContractRow } from "./contract.service.js";
import { listContractItems } from "./contract-items.js";
import { ContractTemplateRegistryService, ContractTemplateInfo } from "./contract-template-registry.service.js";
import { numberToVietnameseWords } from "../../utils/vn-number-words.js";
import { extractDocxLines } from "./payment-request.service.js";
import { mergeDocxWithAltChunkAppendices } from "./docx-altchunk-merge.js";

/**
 * 2 mẫu Chữ ký số (CKS) có phụ lục đi kèm (phiếu đề nghị VNPT-CA, điều khoản
 * sử dụng dịch vụ...). Sau khi render hợp đồng chính, các phụ lục tương ứng
 * được render (qua docxtemplater, cùng `data`) rồi gộp vào cuối bằng kỹ thuật
 * `altChunk` (xem docx-altchunk-merge.ts) để ra 1 file docx duy nhất.
 * File nằm trong backend/templates/contracts/appendix/.
 */
const TEMPLATE_APPENDICES: Record<string, readonly string[]> = {
  cks_token_smartca_dn: ["cks-token-phu-luc-dang-ky.docx", "cks-dieu-khoan-chung.docx"],
  cks_smartca_cn_dn: [
    "cks-cn-thuoc-dn-phu-luc-to-chuc.docx",
    "cks-cn-thuoc-dn-phu-luc-ca-nhan.docx",
    "cks-cn-thuoc-dn-phu-luc-bao-ve-du-lieu.docx",
    "cks-dieu-khoan-chung.docx",
  ],
};

/** Dấu "……" đánh dấu rõ các trường KHÔNG có dữ liệu trong CRM (người đại diện,
 * CCCD, ngày/nơi cấp...) — không tự bịa nội dung, để trống có đánh dấu. */
const BLANK_MARK = "……………";

export class ContractTemplateExportError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface ContractTemplateExportPreview {
  templateKey: string;
  templateLabel: string;
  missingFields: string[];
  lines: string[];
}

interface ItemRow {
  TT: string;
  HangMuc: string;
  DonVi: string;
  SoLuong: string;
  DonGia: string;
  ThanhTien: string;
}

function money(n: number): string {
  return Math.round(n).toLocaleString("vi-VN");
}

export class ContractTemplateExportService {
  private templateDir = path.resolve(process.cwd(), "templates/contracts");
  private registry = new ContractTemplateRegistryService(this.templateDir);

  private async resolveTemplate(templateKey: string | null | undefined): Promise<ContractTemplateInfo> {
    const tpl = templateKey ? await this.registry.get(templateKey) : undefined;
    if (!tpl) {
      throw new ContractTemplateExportError(
        "Đơn hàng chưa có mẫu hợp đồng hợp lệ. Vui lòng chọn mẫu hợp đồng trước khi xuất.",
        400
      );
    }
    if (!tpl.available || !tpl.file) {
      throw new ContractTemplateExportError(
        `Mẫu "${tpl.label}" chưa có file mẫu trong hệ thống. Vui lòng gửi file mẫu để bổ sung.`,
        501
      );
    }
    return tpl;
  }

  private async buildData(contractId: string): Promise<{
    tpl: ContractTemplateInfo;
    data: Record<string, string | ItemRow[]>;
    missingFields: string[];
  }> {
    const rows = await query<ContractRow>("SELECT * FROM contracts WHERE id = ?", [contractId]);
    if (!rows.length) {
      throw new ContractTemplateExportError("Không tìm thấy Đơn hàng", 404);
    }
    const contract = rows[0];
    const tpl = await this.resolveTemplate(contract.contract_template);

    if (!contract.customer_id) {
      throw new ContractTemplateExportError(
        "Đơn hàng chưa gắn khách hàng. Vui lòng cập nhật khách hàng cho đơn trước khi xuất hợp đồng",
        400
      );
    }
    const custRows = await query<{
      name: string;
      identity_code: string | null;
      address: string | null;
      phone: string | null;
      contact_email: string | null;
      customer_code: string | null;
      representative_name: string | null;
      representative_title: string | null;
      representative_id_number: string | null;
      representative_id_issued_at: string | null;
      representative_id_issued_place: string | null;
    }>(
      `SELECT name, identity_code, address, phone, contact_email, customer_code,
        representative_name, representative_title,
        representative_id_number, representative_id_issued_at, representative_id_issued_place
       FROM customers WHERE id = ?`,
      [contract.customer_id]
    );
    if (!custRows.length) {
      throw new ContractTemplateExportError("Không tìm thấy Khách hàng của đơn", 400);
    }
    const customer = custRows[0];

    const missingFields: string[] = [];
    const taxCode = contract.tax_code || customer.identity_code || "";
    if (!taxCode) missingFields.push("Mã số thuế");
    const customerName = contract.customer_name || customer.name;
    const address = customer.address || "";
    if (!address) missingFields.push("Địa chỉ khách hàng");

    // Các trường pháp lý của người đại diện khách hàng lấy từ hồ sơ Khách hàng
    // (không bắt buộc nhập) -> trường nào chưa có thì để trống có đánh dấu,
    // KHÔNG tự bịa, và ghi rõ trong missingFields để FE/báo cáo nêu cho user.
    const representativeFields: Array<{ value: string | null; label: string }> = [
      { value: customer.representative_name, label: "Người đại diện" },
      { value: customer.representative_title, label: "Chức vụ người đại diện" },
      { value: customer.representative_id_number, label: "Số CCCD/Hộ chiếu người đại diện" },
      { value: customer.representative_id_issued_at, label: "Ngày cấp CCCD" },
      { value: customer.representative_id_issued_place, label: "Nơi cấp CCCD" },
    ];
    for (const field of representativeFields) {
      if (!field.value) missingFields.push(field.label);
    }
    const nguoiDaiDien = customer.representative_name || BLANK_MARK;
    // In hoa chức vụ bên A cho đồng bộ với "GIÁM ĐỐC VNPT NAM SÀI GÒN" (chữ
    // in hoa cố định) bên B trong văn bản — feedback khách: nhập thường thì
    // văn bản hiện thường, không đồng bộ 2 bên.
    const chucVu = customer.representative_title
      ? customer.representative_title.toLocaleUpperCase("vi")
      : BLANK_MARK;
    const cccd = customer.representative_id_number || BLANK_MARK;
    const ngayCapCCCD = customer.representative_id_issued_at || BLANK_MARK;
    const noiCapCCCD = customer.representative_id_issued_place || BLANK_MARK;

    const now = new Date();
    const signed = contract.signed_date ? new Date(contract.signed_date) : now;
    const ngay = String(signed.getDate()).padStart(2, "0");
    const thang = String(signed.getMonth() + 1).padStart(2, "0");
    const nam = String(signed.getFullYear());

    const soHopDong = contract.contract_number || `HD-${contract.transaction_code}`;

    const items = await listContractItems(contractId);
    const subtotal = items.reduce((s, i) => s + i.amount, 0) || Number(contract.total_value || 0);
    const vat = Math.round(subtotal * 0.08);
    const total = subtotal + vat;

    const itemRows: ItemRow[] =
      items.length > 0
        ? items.map((item, idx) => ({
            TT: String(idx + 1),
            HangMuc: [item.serviceName, item.packageName].filter(Boolean).join(" - ") || "Dịch vụ",
            DonVi: item.lineType === "device" ? "Cái" : "Gói",
            SoLuong: String(item.quantity),
            DonGia: money(item.unitPrice),
            ThanhTien: money(item.amount),
          }))
        : [
            {
              TT: "1",
              HangMuc: contract.service_name || contract.package_name || "Dịch vụ",
              DonVi: "Gói",
              SoLuong: "1",
              DonGia: money(subtotal),
              ThanhTien: money(subtotal),
            },
          ];

    // 2 tên biến song song cho cùng 1 giá trị: tên cũ (SoHopDong, TenKhachHang...)
    // giữ cho 4 mẫu .docx đang chạy ổn; tên theo đúng chuẩn khách đưa (maHopDong,
    // tenDoanhNghiepA...) cho các mẫu mới (Mẫu 05, Mẫu 06...) — không đụng vào
    // file .docx cũ, chỉ thêm key mới vào cùng object data.
    const data: Record<string, string | ItemRow[]> = {
      Ngay: ngay,
      Thang: thang,
      Nam: nam,
      SoHopDong: soHopDong,
      TenKhachHang: customerName,
      MaSoThue: taxCode,
      DiaChi: address,
      NguoiDaiDien: nguoiDaiDien,
      ChucVu: chucVu,
      CCCD: cccd,
      NgayCapCCCD: ngayCapCCCD,
      NoiCapCCCD: noiCapCCCD,
      items: itemRows,
      TongTruocVAT: money(subtotal),
      ThueVAT: money(vat),
      GiaTriHopDong: money(total),
      BangChu: numberToVietnameseWords(total),

      ngayKy: ngay,
      thangKy: thang,
      namKy: nam,
      maHopDong: soHopDong,
      maGiaoDich: contract.transaction_code,
      maKhachHang: customer.customer_code || taxCode,
      tenDoanhNghiepA: customerName,
      maSoThueA: taxCode,
      diaChiA: address,
      dienThoaiA: customer.phone || BLANK_MARK,
      emailA: customer.contact_email || BLANK_MARK,
      nguoiDaiDienA: nguoiDaiDien,
      chucVuDaiDienA: chucVu,
      soGiayToDaiDienA: cccd,
      ngayGiayToDaiDienA: ngayCapCCCD,
      noiCapGiayToDaiDienA: noiCapCCCD,
      hoTenNhanVien: contract.am_staff || BLANK_MARK,
      // Chưa có chỗ nhập trong CRM — để trống có đánh dấu, không tự bịa.
      ngayCapMaSoThueA: BLANK_MARK,
      noiCapMaSoThueA: BLANK_MARK,
      soTaiKhoanA: BLANK_MARK,
      diaChiTaiKhoanA: BLANK_MARK,
      soGiayUyQuyenA: BLANK_MARK,
      ngayGiayUyQuyenA: BLANK_MARK,
      donViUyQuyenA: BLANK_MARK,
      tongGiaTriHopDong: money(total),
      tongGiaTriHopDongBangChu: numberToVietnameseWords(total),

      // Bảng giá cước 1 dòng của mẫu Fiber (05)/BRCĐ (06) — các dòng dịch vụ
      // (không tính thiết bị/phí lắp đặt) gộp lại vì mẫu chỉ có 1 dòng hiển thị.
      // "diaChiLapDat" CRM chưa có chỗ lưu riêng — để trống có đánh dấu, không
      // tự bịa. "thanhTienChuaVAT"/"thueVAT" cũng để trống: từ khi đơn giá chọn
      // theo danh mục tự gồm VAT, hệ thống không còn lưu lại % VAT đã áp dụng
      // cho từng dòng để tách riêng phần thuế một cách chính xác.
      loaiHinhDichVu:
        items
          .filter((i) => i.lineType === "service")
          .map((i) => [i.serviceName, i.packageName].filter(Boolean).join(" - "))
          .filter(Boolean)
          .join("; ") || BLANK_MARK,
      diaChiLapDat: BLANK_MARK,
      maThueBaoDichVu:
        items
          .filter((i) => i.lineType === "service")
          .map((i) => i.subscriberCode)
          .filter(Boolean)
          .join("; ") || BLANK_MARK,
      phiLapDat: money(items.filter((i) => i.lineType === "device").reduce((s, i) => s + i.amount, 0)),
      thanhTienChuaVAT: BLANK_MARK,
      thueVAT: BLANK_MARK,
      tongCongDichVu: money(subtotal),
    };

    return { tpl, data, missingFields };
  }

  private renderDocxFile(filePath: string, data: Record<string, unknown>, dollarDelimiters?: boolean): Buffer {
    if (!fs.existsSync(filePath)) {
      throw new ContractTemplateExportError(`Không tìm thấy file mẫu: ${filePath}`, 501);
    }
    const content = fs.readFileSync(filePath, "binary");
    const zip = new PizZip(content);
    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => BLANK_MARK,
      ...(dollarDelimiters ? { delimiters: { start: "${", end: "}" } } : {}),
    });
    doc.render(data);
    return doc.getZip().generate({ type: "nodebuffer", compression: "DEFLATE" });
  }

  private render(tpl: ContractTemplateInfo, data: Record<string, unknown>): Buffer {
    return this.renderDocxFile(path.join(this.templateDir, tpl.file as string), data, tpl.dollarDelimiters);
  }

  /** Render hợp đồng chính và gộp thêm các phụ lục (nếu mẫu có khai báo trong
   * TEMPLATE_APPENDICES) thành 1 file docx duy nhất bằng altChunk. */
  private renderWithAppendices(tpl: ContractTemplateInfo, data: Record<string, unknown>): Buffer {
    const mainDocx = this.render(tpl, data);
    const appendixFiles = TEMPLATE_APPENDICES[tpl.key];
    if (!appendixFiles?.length) {
      return mainDocx;
    }
    const appendixDocxs = appendixFiles.map((fileName) =>
      this.renderDocxFile(path.join(this.templateDir, "appendix", fileName), data, tpl.dollarDelimiters)
    );
    return mergeDocxWithAltChunkAppendices(mainDocx, appendixDocxs);
  }

  async preview(contractId: string): Promise<ContractTemplateExportPreview> {
    const { tpl, data, missingFields } = await this.buildData(contractId);
    const docx = this.render(tpl, data);
    const lines = extractDocxLines(docx);
    return { templateKey: tpl.key, templateLabel: tpl.label, missingFields, lines };
  }

  async renderFile(contractId: string): Promise<{ docx: Buffer; tpl: ContractTemplateInfo }> {
    const { tpl, data } = await this.buildData(contractId);
    const docx = this.renderWithAppendices(tpl, data);
    return { docx, tpl };
  }
}
