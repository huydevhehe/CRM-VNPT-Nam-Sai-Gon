import { apiFetch, apiFetchRaw } from "./client";
import { DebtRecord, DebtStatus } from "@/lib/crm/types/crm.types";

/**
 * Field thô (snake_case) trả về từ `backend/src/modules/debt/debt.service.ts`
 * (bảng SQLite `debts`) — khác camelCase của `DebtRecord`.
 */
interface DebtApiRow {
  id: string;
  staff_name: string;
  service_group: string;
  payment_code: string;
  subscriber_code: string;
  customer_name: string;
  installation_address: string;
  immediate_debt: number;
  cumulative_debt: number;
  collected_amount: number;
  status: string;
  document_ref?: string | null;
  month: string;
}

function mapDebtRow(row: DebtApiRow): DebtRecord {
  return {
    id: row.id,
    staffName: row.staff_name,
    serviceGroup: row.service_group,
    paymentCode: row.payment_code,
    subscriberCode: row.subscriber_code,
    customerName: row.customer_name,
    installationAddress: row.installation_address,
    immediateDebt: Number(row.immediate_debt) || 0,
    cumulativeDebt: Number(row.cumulative_debt) || 0,
    collectedAmount: Number(row.collected_amount) || 0,
    status: row.status as DebtStatus,
    documentRef: row.document_ref || undefined,
    month: row.month,
  };
}

export interface GetDebtsParams {
  month?: string;
  staff?: string;
  status?: string;
}

export async function getDebts(
  params: GetDebtsParams = {}
): Promise<DebtRecord[]> {
  const search = new URLSearchParams();
  if (params.month) search.set("month", params.month);
  if (params.staff) search.set("staff", params.staff);
  if (params.status) search.set("status", params.status);
  const qs = search.toString();

  const rows = await apiFetch<DebtApiRow[]>(`/debts${qs ? `?${qs}` : ""}`);
  return rows.map(mapDebtRow);
}

export interface CreateSingleDebtInput {
  staffName: string;
  serviceGroup: string;
  paymentCode: string;
  subscriberCode: string;
  customerName: string;
  installationAddress?: string;
  immediateDebt: number;
  cumulativeDebt: number;
  month: string;
}

/** Admin thêm 1 bản ghi nợ lẻ (ngoài luồng import Excel). `POST /api/debts`. */
export async function createDebt(
  input: CreateSingleDebtInput
): Promise<DebtRecord> {
  const row = await apiFetch<DebtApiRow>("/debts", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return mapDebtRow(row);
}

export interface ImportDebtsResult {
  success: boolean;
  sheetName: string;
  totalProcessed: number;
  importedCount: number;
  skippedCount: number;
  /** Số bản ghi tháng này đã bị thay thế (import lại cùng tháng không cộng dồn). */
  replacedCount: number;
  errors: string[];
}

/**
 * Gọi `POST /api/debts/import` (multipart/form-data qua multer).
 *
 * Lưu ý: endpoint này trả thẳng `{success, sheetName, importedCount, ...}`
 * (không bọc trong `data` như các API khác), nên dùng `apiFetchRaw` (thay vì
 * `apiFetch`) để tránh bị unwrap nhầm thành `undefined` nhưng vẫn được gắn
 * token + bắn event `vnpt:unauthorized` khi gặp 401. Việc gửi `FormData` vẫn
 * để browser tự set `Content-Type: multipart/form-data; boundary=...`
 * (không set tay).
 */
export async function importDebtsExcel(
  file: File,
  month: string,
  operator?: string
): Promise<ImportDebtsResult> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("month", month);
  if (operator) {
    formData.append("operator", operator);
  }

  const payload = await apiFetchRaw<
    ImportDebtsResult | { success: false; message: string } | undefined
  >("/debts/import", {
    method: "POST",
    body: formData,
  });

  if (!payload || payload.success === false) {
    const message =
      (payload as { message?: string } | undefined)?.message ||
      "Import thất bại";
    throw new Error(message);
  }

  return payload as ImportDebtsResult;
}

/** Xóa 1 bản ghi nợ lẻ. Gọi `DELETE /api/debts/:id` (Admin only). */
export async function deleteDebt(id: string): Promise<void> {
  await apiFetchRaw<{ success: boolean; message?: string }>(`/debts/${id}`, {
    method: "DELETE",
  });
}

/**
 * Xóa toàn bộ dữ liệu nợ của 1 tháng (upload nhầm, cần xóa sạch để nhập
 * lại). Gọi `DELETE /api/debts?month=YYYY-MM` (Admin only). Trả về số bản
 * ghi đã xóa.
 */
export async function deleteDebtsByMonth(month: string): Promise<number> {
  const payload = await apiFetchRaw<{
    success: boolean;
    removedCount?: number;
    message?: string;
  }>(`/debts?month=${encodeURIComponent(month)}`, {
    method: "DELETE",
  });
  if (!payload || payload.success === false) {
    throw new Error(payload?.message || "Xóa dữ liệu thất bại");
  }
  return payload.removedCount ?? 0;
}

/**
 * Nhân viên chăm (hoặc Admin) ghi nhận đã thu nợ cho 1 thuê bao — chuyển
 * trạng thái sang "Đã gạch nợ". Gọi `PATCH /api/debts/:id/gach-no`.
 * Nhân viên thường chỉ gạch nợ được bản ghi của chính mình (backend ép).
 */
export async function gachNoDebt(
  id: string,
  amount: number,
  documentRef?: string
): Promise<void> {
  const payload = await apiFetchRaw<{ success: boolean; message?: string }>(
    `/debts/${id}/gach-no`,
    {
      method: "PATCH",
      body: JSON.stringify({ amount, documentRef: documentRef || undefined }),
    }
  );
  if (!payload || payload.success === false) {
    throw new Error(payload?.message || "Gạch nợ thất bại");
  }
}
