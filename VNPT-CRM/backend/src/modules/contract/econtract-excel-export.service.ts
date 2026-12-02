import * as XLSX from "xlsx";
import { query } from "../../database/db.js";
import { ContractRow } from "./contract.service.js";
import { SettingsService } from "../settings/settings.service.js";

/**
 * Xuất Excel hợp đồng theo đúng tên biến hệ thống eContract của VNPT (feedback
 * 02/12 — Khoa gửi ảnh file "Mẫu 06 _ VNPT eContract" làm mẫu), để import
 * thẳng lên hệ thống hợp đồng điện tử VNPT thay vì gõ tay lại.
 *
 * Bên A (${xxxKH}) lấy từ Khách hàng/Đơn hàng trong CRM. Bên B (${xxxB}) là
 * thông tin pháp lý cố định của VNPT, Admin tự nhập 1 lần qua Cài đặt hệ
 * thống (Thông tin Bên B dùng khi xuất Excel eContract) — field nào Admin
 * chưa nhập thì để trống, KHÔNG tự bịa.
 *
 * Các cờ hình thức thanh toán/nhận thông báo (!pThucTT{...}, !htNhanTB{...})
 * CRM hiện KHÔNG lưu dữ liệu tương ứng — luôn để trống (0), cần điền tay sau
 * khi import nếu cần.
 */
export class EcontractExcelExportError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

interface VariableRow {
  variable: string;
  value: string;
}

export class EcontractExcelExportService {
  async buildRows(contractId: string): Promise<VariableRow[]> {
    const rows = await query<ContractRow>("SELECT * FROM contracts WHERE id = ?", [contractId]);
    if (!rows.length) {
      throw new EcontractExcelExportError("Không tìm thấy Đơn hàng", 404);
    }
    const contract = rows[0];

    if (!contract.customer_id) {
      throw new EcontractExcelExportError(
        "Đơn hàng chưa gắn khách hàng. Vui lòng cập nhật khách hàng cho đơn trước khi xuất.",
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
      throw new EcontractExcelExportError("Không tìm thấy Khách hàng của đơn", 400);
    }
    const customer = custRows[0];

    const paymentConfig = await SettingsService.getPaymentConfig();
    const partyB = await SettingsService.getEcontractPartyBConfig();

    const taxCode = contract.tax_code || customer.identity_code || "";
    const signed = contract.signed_date ? new Date(contract.signed_date) : new Date();
    const ngay = String(signed.getDate()).padStart(2, "0");
    const thang = String(signed.getMonth() + 1).padStart(2, "0");
    const nam = String(signed.getFullYear());

    const rowsOut: VariableRow[] = [
      { variable: "${ngayKy}", value: ngay },
      { variable: "${thangKy}", value: thang },
      { variable: "${namKy}", value: nam },
      { variable: "${tenKH}", value: contract.customer_name || customer.name || "" },
      // Số GCN ĐKDN không được lưu riêng trong CRM — dùng chung MST (đã gộp
      // làm 1 theo quy định hiện hành cho doanh nghiệp).
      { variable: "${soGiayCNDKDNKH}", value: taxCode },
      { variable: "${noiCapGiayCNDKDNKH}", value: "" },
      { variable: "${ngayCapGiayCNDKDNKH}", value: "" },
      { variable: "${diaChiKH}", value: customer.address || "" },
      { variable: "${tenDaiDienKH}", value: customer.representative_name || "" },
      { variable: "${chucVuDaiDienKH}", value: customer.representative_title || "" },
      { variable: "${soGiayUyQuyenKH}", value: "" },
      { variable: "${ngayCapGiayUyQuyenKH}", value: "" },
      { variable: "${soGiayToKH}", value: customer.representative_id_number || "" },
      { variable: "${noiCapGiayToKH}", value: customer.representative_id_issued_place || "" },
      { variable: "${ngayCapGiayToKH}", value: customer.representative_id_issued_at || "" },
      { variable: "${soTaiKhoanKH}", value: "" },
      { variable: "${nganHangTaiKhoanKH}", value: "" },
      { variable: "${maSoThueKH}", value: taxCode },
      { variable: "${soDienThoaiKH}", value: customer.phone || "" },
      { variable: "${emailKH}", value: customer.contact_email || "" },
      { variable: "${thongTinKhacKH}", value: "" },

      { variable: "${tenDoanhNghiepB}", value: paymentConfig.paymentBeneficiary },
      { variable: "${soGiayUQDonViB}", value: "" },
      { variable: "${ngayCapUQDonViB}", value: "" },
      { variable: "${diaChiB}", value: partyB.address },
      { variable: "${soDkdnB}", value: partyB.businessRegNo },
      { variable: "${noiCapSoDkdnB}", value: partyB.businessRegIssuePlace },
      { variable: "${ngayCapSoDkdnB}", value: partyB.businessRegIssueDate },
      { variable: "${tenDaiDienB}", value: paymentConfig.paymentSignerName },
      { variable: "${chucVuDaiDienB}", value: partyB.signerTitle },
      { variable: "${soGiayUyQuyenB}", value: "" },
      { variable: "${ngayGiayUyQuyenB}", value: "" },
      { variable: "${doiTuongUyQuyenB}", value: "" },
      { variable: "${stkB}", value: paymentConfig.paymentAccountNo },
      { variable: "${diaChiStkB}", value: paymentConfig.paymentBankName },
      { variable: "${maSoThueB}", value: partyB.taxCode },
      { variable: "${sdtB}", value: partyB.phone },

      { variable: "${soHD}", value: contract.contract_number || "" },
      { variable: "${maKH}", value: customer.customer_code || "" },
      { variable: "${tongCong}", value: String(Math.round(Number(contract.total_value || 0))) },

      // CRM chưa lưu hình thức thanh toán/nhận thông báo theo đúng các cờ
      // này — luôn để 0, cần điền tay sau khi import nếu cần.
      { variable: "!pThucTT{chuyenKhoan}", value: "0" },
      { variable: "!htNhanTB{congTTDT}", value: "0" },
      { variable: "!pThucTT{tuDong}", value: "0" },
      { variable: "!htNhanTB{email}", value: "0" },
      { variable: "!pThucTT{diemGD}", value: "0" },
      { variable: "!pThucTT{khac}", value: "0" },
    ];

    return rowsOut;
  }

  async renderFile(contractId: string): Promise<Buffer> {
    const rows = await this.buildRows(contractId);

    const aoa: (string | number)[][] = [
      ["", "Biến trong hợp đồng (không được xóa/cập nhật)", "Giá trị cần điền"],
      ...rows.map((r, idx) => [idx, r.variable, r.value]),
    ];

    const sheet = XLSX.utils.aoa_to_sheet(aoa);
    sheet["!cols"] = [{ wch: 4 }, { wch: 28 }, { wch: 50 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, "Thông tin hợp đồng");
    return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  }
}
