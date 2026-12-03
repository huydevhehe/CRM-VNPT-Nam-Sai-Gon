import { query, run } from "../../database/db.js";
import { todayVn } from "../../utils/date-vn.js";
import { PREPAID_PAYMENT_METHOD } from "../../constants/org.js";
import { refreshCustomerSummary, type ServiceDb } from "./service.service.js";

export const DEFAULT_TERM_MONTHS = 12;
/**
 * Chỉ dịch vụ Hóa đơn điện tử (thuê bao liên tục, không có mốc hết hạn) mới
 * không có thời hạn cố định thật sự — mọi dịch vụ khác giờ bắt buộc AM nhập
 * Số tháng ở `contract-items.ts` (xem `TERM_MONTHS_REQUIRED_MESSAGE`), nên
 * nhánh fallback này chỉ còn là lưới an toàn cho dữ liệu cũ (tạo trước khi có
 * rule bắt buộc) chưa có `term_months`. Cột `expiration_date` vẫn NOT NULL
 * nên không để trống được — dùng mốc rất xa (10 năm) để không bao giờ lọt
 * vào cửa sổ "sắp hết hạn" (30 ngày).
 */
export const NO_FIXED_TERM_MONTHS = 120;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;
const VN_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Chuẩn hóa chuỗi ngày (YYYY-MM-DD hoặc DD/MM/YYYY) về YYYY-MM-DD; không hợp lệ -> null. */
export function normalizeDateIso(raw: string | null | undefined): string | null {
  const text = (raw ?? "").trim();
  if (!text) return null;

  let y: number;
  let m: number;
  let d: number;
  const iso = ISO_DATE.exec(text);
  const vn = VN_DATE.exec(text);
  if (iso) {
    [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else if (vn) {
    [d, m, y] = [Number(vn[1]), Number(vn[2]), Number(vn[3])];
  } else {
    return null;
  }
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Cộng `months` tháng vào ngày YYYY-MM-DD, kẹp về ngày cuối tháng (31/1 + 1 tháng -> 28/2 hoặc 29/2). */
export function addMonthsIso(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const total = m - 1 + months;
  const year = y + Math.floor(total / 12);
  const month = (total % 12) + 1;
  const day = Math.min(d, daysInMonth(year, month));
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Cộng `days` ngày vào ngày YYYY-MM-DD. */
export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

interface ContractForSync {
  id: string;
  subscriber_codes: string;
  customer_id: string | null;
  am_staff: string | null;
  service_group: string | null;
  service_name: string | null;
  package_name: string | null;
  payment_method: string | null;
  signed_date: string | null;
  term_months: number | null;
  created_date: string | null;
}

interface CustomerForSync {
  id: string;
  name: string;
  am_staff: string | null;
  am_caring_staff: string | null;
}

interface ExistingService {
  id: string;
  customer_id: string | null;
  service_code: string;
  service_name: string;
  service_group: string | null;
  package_name: string | null;
  payment_type: string | null;
  staff_name: string | null;
  expiration_date: string | null;
}

interface ServiceLineItem {
  id: string;
  subscriber_code: string | null;
  service_name: string | null;
  service_group: string | null;
  package_name: string | null;
  term_months: number | null;
  payment_type: string | null;
}

function parseCodes(raw: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  for (const item of parsed) {
    const code = String(item ?? "").trim();
    if (code) seen.add(code);
  }
  return Array.from(seen);
}

/**
 * Đồng bộ danh sách "Dịch vụ - Mã thuê bao" của khách theo một đơn hàng: mỗi mã
 * thuê bao trong đơn là một dòng `services` (gắn `contract_id`). Mã đã có ở
 * khách (cùng `service_code`) thì cập nhật dòng đó và liên kết sang đơn; mã bị
 * bỏ khỏi đơn thì xóa dòng đã liên kết với đơn. Cuối cùng cập nhật chuỗi tóm tắt
 * dịch vụ của mọi khách bị ảnh hưởng (khách cũ và khách mới của đơn).
 */
export async function syncServicesFromContract(
  contractId: string,
  db: ServiceDb = { query, run }
): Promise<void> {
  const contractRows = await db.query<ContractForSync>(
    `SELECT id, subscriber_codes, customer_id, am_staff, service_group, service_name,
            package_name, payment_method, signed_date, term_months,
            to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS created_date
     FROM contracts WHERE id = ?`,
    [contractId]
  );
  if (!contractRows.length) return;
  const contract = contractRows[0];

  const linked = await db.query<ExistingService>("SELECT * FROM services WHERE contract_id = ?", [
    contractId,
  ]);
  const affected = new Set<string>();
  for (const s of linked) if (s.customer_id) affected.add(s.customer_id);

  const customerRows = contract.customer_id
    ? await db.query<CustomerForSync>(
        "SELECT id, name, am_staff, am_caring_staff FROM customers WHERE id = ?",
        [contract.customer_id]
      )
    : [];
  const customer = customerRows[0];

  // T8 (STT 10): ưu tiên đọc từng dòng `contract_items` (mỗi dòng dịch vụ một
  // mã thuê bao riêng, có thể có tên dịch vụ/gói cước/nhóm riêng theo dòng).
  // Đơn chưa có dòng nào (chưa migrate / chưa từng qua create-update mới) thì
  // dùng lại đúng cách cũ (subscriber_codes + các cột tóm tắt của đơn).
  const itemRows = customer
    ? await db.query<ServiceLineItem>(
        `SELECT id, subscriber_code, service_name, service_group, package_name, term_months, payment_type
         FROM contract_items WHERE contract_id = ? AND line_type = 'service' ORDER BY line_no`,
        [contractId]
      )
    : [];

  interface LineSource {
    code: string;
    serviceName: string | null;
    serviceGroup: string | null;
    packageName: string | null;
    /** Hình thức/thời hạn riêng của dòng — để trống thì dùng chung của cả đơn. */
    termMonths: number | null;
    paymentType: string | null;
  }

  const lines: LineSource[] = itemRows.length
    ? itemRows
        .filter((i) => i.subscriber_code && i.subscriber_code.trim())
        .map((i) => ({
          code: (i.subscriber_code as string).trim(),
          serviceName: i.service_name ?? null,
          serviceGroup: i.service_group ?? null,
          packageName: i.package_name ?? null,
          termMonths: i.term_months ?? null,
          paymentType: i.payment_type ?? null,
        }))
    : (customer ? parseCodes(contract.subscriber_codes) : []).map((code) => ({
        code,
        serviceName: null,
        serviceGroup: null,
        packageName: null,
        termMonths: null,
        paymentType: null,
      }));

  const startDate =
    normalizeDateIso(contract.signed_date) ?? normalizeDateIso(contract.created_date) ?? todayVn();

  const kept = new Set<string>();

  if (customer) {
    affected.add(customer.id);
    const atCustomer = await db.query<ExistingService>(
      "SELECT * FROM services WHERE customer_id = ?",
      [customer.id]
    );

    for (const line of lines) {
      const code = line.code;
      // Đã có ở đúng đơn này (đang sửa lại đơn, không phải gia hạn) thì ưu tiên
      // khớp trước — không được đẩy ngày bắt đầu tới mỗi lần lưu lại đơn.
      const sameContractExisting = linked.find(
        (s) => s.customer_id === customer.id && s.service_code === code && !kept.has(s.id)
      );
      const otherExistingAtCustomer = atCustomer.find((s) => s.service_code === code && !kept.has(s.id));
      const target =
        sameContractExisting ??
        otherExistingAtCustomer ??
        linked.find((s) => s.service_code === code && !kept.has(s.id));

      // Gia hạn trùng mã thuê bao (đơn mới, khác đơn cũ) với dịch vụ cũ đã có
      // ngày kết thúc: ngày bắt đầu kỳ mới nối tiếp ngay sau ngày kết thúc cũ,
      // không lấy ngày ký/tạo đơn hàng.
      const renewalPrior = !sameContractExisting ? otherExistingAtCustomer : null;
      const lineStartDate =
        renewalPrior?.expiration_date ? addDaysIso(renewalPrior.expiration_date, 1) : startDate;

      // Hình thức/thời hạn: dòng có giá trị riêng thì ưu tiên, không thì dùng
      // chung của cả đơn. Chỉ ép mặc định 12 tháng cho "Trả trước" (luôn có
      // thời hạn thật); các hình thức khác (vd VNPT Invoice) không có thời hạn
      // cố định — không nhập tay thì dùng mốc rất xa, không ép 12 tháng.
      const linePaymentType = line.paymentType || contract.payment_method || null;
      const lineFallbackTerm =
        linePaymentType === PREPAID_PAYMENT_METHOD ? DEFAULT_TERM_MONTHS : NO_FIXED_TERM_MONTHS;
      const lineTermMonths =
        Number.isInteger(line.termMonths) && (line.termMonths as number) > 0
          ? (line.termMonths as number)
          : Number.isInteger(Number(contract.term_months)) && Number(contract.term_months) > 0
            ? Number(contract.term_months)
            : lineFallbackTerm;
      const lineEndDate = addMonthsIso(lineStartDate, lineTermMonths);

      const serviceName =
        line.serviceName?.trim() ||
        contract.service_name?.trim() ||
        contract.package_name?.trim() ||
        target?.service_name ||
        "Dịch vụ";
      const staffName =
        contract.am_staff?.trim() ||
        customer.am_staff?.trim() ||
        customer.am_caring_staff?.trim() ||
        target?.staff_name ||
        "";
      const serviceGroup = line.serviceGroup || contract.service_group || target?.service_group || null;
      const packageName = line.packageName || contract.package_name || target?.package_name || null;
      const paymentType = linePaymentType || target?.payment_type || null;

      if (target) {
        await db.run(
          `UPDATE services SET
            customer_id = ?, customer_name = ?, service_name = ?, service_group = ?,
            package_name = ?, payment_type = ?, staff_name = ?,
            start_date = ?, expiration_date = ?, contract_id = ?
           WHERE id = ?`,
          [
            customer.id,
            customer.name,
            serviceName,
            serviceGroup,
            packageName,
            paymentType,
            staffName,
            lineStartDate,
            lineEndDate,
            contractId,
            target.id,
          ]
        );
        kept.add(target.id);
      } else {
        const id = `SRV-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        await db.run(
          `INSERT INTO services (
            id, customer_name, service_name, service_code, start_date, expiration_date, staff_name,
            customer_id, service_group, package_name, payment_type, contract_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            customer.name,
            serviceName,
            code,
            lineStartDate,
            lineEndDate,
            staffName,
            customer.id,
            serviceGroup,
            packageName,
            paymentType,
            contractId,
          ]
        );
        kept.add(id);
      }
    }
  }

  for (const s of linked) {
    if (!kept.has(s.id)) {
      await db.run("DELETE FROM services WHERE id = ?", [s.id]);
    }
  }

  for (const customerId of affected) {
    await refreshCustomerSummary(customerId, db);
  }
}
