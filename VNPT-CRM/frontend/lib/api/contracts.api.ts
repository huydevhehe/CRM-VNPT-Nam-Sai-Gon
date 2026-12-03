import { API_BASE_URL, apiFetch, getToken } from "./client";
import { ContractItemInput, ContractRecord, ContractTemplateOption } from "@/lib/crm/types/crm.types";

export type UpdateContractStatusInput = Partial<
  Pick<ContractRecord, "deploymentStatus" | "paymentStatus" | "documentStatus" | "totalValue">
>;

export type CreateContractInput = Pick<ContractRecord, "transactionCode" | "channel"> & {
  /** T9 (STT 10): nhiều dòng dịch vụ/thiết bị — server tự tính lại `totalValue` từ các dòng. */
  items: ContractItemInput[];
  /** Tương thích payload cũ (không dùng khi đã có `items`). */
  subscriberCodes?: string[];
  totalValue?: number;
  customerId: string;
  leadId?: string | null;
  territoryId?: string | null;
  amStaff?: string | null;
  serviceGroup?: string | null;
  serviceName?: string | null;
  packageName?: string | null;
  paymentMethod?: string | null;
  taxCode?: string | null;
  contractNumber?: string | null;
  /** Mã hợp đồng (từ OneBSS, nhập tay) — để trống Số hợp đồng + có mã này thì server tự ghép. */
  contractCode?: string | null;
  signedDate?: string | null;
  termMonths?: number | null;
  prepaidMonths?: number | null;
  channelSourceId?: string | null;
  referredByCtvId?: string | null;
  /** Mẫu hợp đồng (T10, STT 11) — bắt buộc khi tạo mới. */
  contractTemplate?: string | null;
  /** "new" (mặc định) | "renewal" — feedback 03/12. */
  orderType?: "new" | "renewal";
};

export type UpdateContractInfoInput = Partial<CreateContractInput>;

export function getContracts(): Promise<ContractRecord[]> {
  return apiFetch<ContractRecord[]>("/contracts");
}

export function createContract(data: CreateContractInput): Promise<ContractRecord> {
  return apiFetch<ContractRecord>("/contracts", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function updateContractInfo(
  id: string,
  patch: UpdateContractInfoInput
): Promise<ContractRecord> {
  return apiFetch<ContractRecord>(`/contracts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export function updateContractStatus(
  id: string,
  patch: UpdateContractStatusInput
): Promise<ContractRecord> {
  return apiFetch<ContractRecord>(`/contracts/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export interface ContractPaymentDto {
  id: string;
  contractId: string;
  amount: number;
  paidDate: string;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface AddPaymentInput {
  amount: number;
  paidDate?: string;
  note?: string;
}

export function getContractPayments(contractId: string): Promise<ContractPaymentDto[]> {
  return apiFetch<ContractPaymentDto[]>(`/contracts/${contractId}/payments`);
}

export function addContractPayment(
  contractId: string,
  data: AddPaymentInput
): Promise<ContractRecord> {
  return apiFetch<ContractRecord>(`/contracts/${contractId}/payments`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function deleteContractPayment(paymentId: string): Promise<ContractRecord> {
  return apiFetch<ContractRecord>(`/contracts/payments/${paymentId}`, {
    method: "DELETE",
  });
}

export interface AddPaymentWithProofInput {
  amount: number;
  /** Mã chứng từ/UNC — bắt buộc. */
  documentRef: string;
  /** Nhân viên ghi nhận (mặc định AM phát triển, có thể đổi) — bắt buộc. */
  staffName: string;
  /** Trạng thái thanh toán muốn đặt sau khi ghi nhận ("Tạm ứng" hoặc "Đã thanh toán"). */
  status: string;
  note?: string;
  /** Ảnh hoặc file UNC đính kèm — bắt buộc. */
  file: File;
}

/** Ghi nhận thu tiền kèm mã chứng từ + file đính kèm bắt buộc, dùng khi đổi Trạng thái thanh toán sang Tạm ứng/Đã thanh toán. */
export function addContractPaymentWithProof(
  contractId: string,
  data: AddPaymentWithProofInput
): Promise<ContractRecord> {
  const formData = new FormData();
  formData.append("amount", String(data.amount));
  formData.append("documentRef", data.documentRef);
  formData.append("staffName", data.staffName);
  formData.append("status", data.status);
  if (data.note) formData.append("note", data.note);
  formData.append("file", data.file);
  return apiFetch<ContractRecord>(`/contracts/${contractId}/payments/with-proof`, {
    method: "POST",
    body: formData,
  });
}

export interface PaymentExportRecordDto {
  id: string;
  contractId: string;
  docNumber: string;
  eoNumber: string | null;
  exportedBy: string | null;
  exportedAt: string;
  transactionCode?: string;
  customerName?: string;
}

export interface PaymentRequestPreviewDto {
  /** Số kế tiếp gợi ý (chưa cấp); rỗng nếu năm nay chưa có số nào. */
  suggestedDocNumber: string;
  missingFields: string[];
  /** Các dòng chữ của văn bản đã điền dữ liệu (để xem trước). */
  lines: string[];
  /** Lần cấp số gần nhất của đơn này (nếu có). */
  latestExport: PaymentExportRecordDto | null;
  /** Máy chủ có xuất được PDF (đã cài LibreOffice) hay không. */
  pdfAvailable: boolean;
}

export interface ConfirmedPaymentExportDto extends PaymentExportRecordDto {
  /** true = dùng lại số đã cấp trước đó, không cấp số mới. */
  reused: boolean;
}

/** Xem trước văn bản đề nghị thanh toán. KHÔNG cấp/tiêu số văn bản. */
export function getPaymentRequestPreview(
  contractId: string,
  docNumber?: string,
  eoNumber?: string
): Promise<PaymentRequestPreviewDto> {
  const params = new URLSearchParams();
  if (docNumber?.trim()) params.set("docNumber", docNumber.trim());
  if (eoNumber?.trim()) params.set("eoNumber", eoNumber.trim());
  const query = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<PaymentRequestPreviewDto>(`/contracts/${contractId}/payment-request/preview${query}`);
}

/**
 * Xác nhận lấy số văn bản (điểm duy nhất tiêu số). Bỏ trống `docNumber` để hệ thống
 * tự cấp số kế tiếp; `reuseLatest` dùng lại số đã cấp của đơn này.
 */
export function confirmPaymentRequest(
  contractId: string,
  input: { docNumber?: string; eoNumber?: string; reuseLatest?: boolean }
): Promise<ConfirmedPaymentExportDto> {
  return apiFetch<ConfirmedPaymentExportDto>(`/contracts/${contractId}/payment-request/confirm`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type PaymentRequestFormat = "docx" | "pdf";

/** Tải file của một lần đã cấp số (DOCX và PDF cùng số). Ném Error tiếng Việt khi server từ chối. */
export async function downloadPaymentRequestFile(
  contractId: string,
  exportId: string,
  format: PaymentRequestFormat
): Promise<Blob> {
  return fetchPaymentRequestBlob(
    `/contracts/${contractId}/payment-request/file?exportId=${encodeURIComponent(exportId)}&format=${format}`
  );
}

/** Bản PDF xem trước (chưa cấp số) để hiển thị trong khung xem trước. */
export async function fetchPaymentRequestPreviewPdf(contractId: string, docNumber?: string): Promise<Blob> {
  const query = docNumber?.trim() ? `?docNumber=${encodeURIComponent(docNumber.trim())}` : "";
  return fetchPaymentRequestBlob(`/contracts/${contractId}/payment-request/preview-file${query}`);
}

/** Tải file Word nháp (chưa cấp số, số hiển thị chỉ là số dự kiến). */
export async function fetchPaymentRequestPreviewDocx(contractId: string, docNumber?: string): Promise<Blob> {
  const params = new URLSearchParams({ format: "docx" });
  if (docNumber?.trim()) params.set("docNumber", docNumber.trim());
  return fetchPaymentRequestBlob(`/contracts/${contractId}/payment-request/preview-file?${params.toString()}`);
}

async function fetchPaymentRequestBlob(path: string): Promise<Blob> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new Error("Không kết nối được máy chủ. Vui lòng thử lại.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || `Lỗi tải file (${res.status})`);
  }
  return res.blob();
}

export function listPaymentExports(): Promise<PaymentExportRecordDto[]> {
  return apiFetch<PaymentExportRecordDto[]>("/contracts/payment-requests");
}

export interface CtvCommissionGapDto {
  id: string;
  transactionCode: string;
  customerName: string;
  totalValue: number;
}

/** Báo cáo chỉ đọc: đơn Hoàn tất, kênh CTV giới thiệu nhưng thiếu CTV (Admin tự xử lý tay). */
export function getCtvCommissionGaps(): Promise<CtvCommissionGapDto[]> {
  return apiFetch<CtvCommissionGapDto[]>("/contracts/ctv-commission-gaps");
}

// --- T10 (STT 11): bộ mẫu hợp đồng bắt buộc + xuất hợp đồng + xóa đơn hàng ---

/** Danh sách mẫu hợp đồng (7 mẫu cố định) — mẫu `available=false` chưa có file, FE phải vô hiệu hóa nút xuất. */
export function getContractTemplates(): Promise<ContractTemplateOption[]> {
  return apiFetch<ContractTemplateOption[]>("/contracts/templates");
}

/** Admin đổi tên hiển thị của 1 mẫu hợp đồng. */
export function renameContractTemplate(key: string, label: string): Promise<ContractTemplateOption> {
  return apiFetch<ContractTemplateOption>(`/contracts/templates/${key}`, {
    method: "PATCH",
    body: JSON.stringify({ label }),
  });
}

/** Tải file mẫu .docx hiện tại của 1 mẫu hợp đồng, để chỉnh sửa giữ đúng placeholder rồi upload lại. */
export async function downloadContractTemplate(key: string): Promise<Blob> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/contracts/templates/${key}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
  } catch {
    throw new Error("Không kết nối được máy chủ. Vui lòng thử lại.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || `Lỗi tải file mẫu (${res.status})`);
  }
  return res.blob();
}

/** Admin thay file mẫu .docx của 1 mẫu hợp đồng (kể cả mẫu "Chưa có mẫu"). */
export function uploadContractTemplate(key: string, file: File): Promise<ContractTemplateOption> {
  const formData = new FormData();
  formData.append("file", file);
  return apiFetch<ContractTemplateOption>(`/contracts/templates/${key}/upload`, {
    method: "POST",
    body: formData,
  });
}

export interface ContractExportPreviewDto {
  templateKey: string;
  templateLabel: string;
  missingFields: string[];
  lines: string[];
}

/** Xem trước nội dung hợp đồng điền từ mẫu. Ném lỗi 501 tiếng Việt nếu mẫu chưa có file. */
export function getContractExportPreview(contractId: string): Promise<ContractExportPreviewDto> {
  return apiFetch<ContractExportPreviewDto>(`/contracts/${contractId}/contract-export/preview`);
}

/** Tải Excel hợp đồng theo đúng tên biến hệ thống eContract của VNPT, để import thẳng lên hệ thống đó. */
export async function downloadEcontractExcel(contractId: string): Promise<Blob> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/contracts/${contractId}/econtract-excel`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new Error("Không kết nối được máy chủ. Vui lòng thử lại.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || `Lỗi tải file (${res.status})`);
  }
  return res.blob();
}

export type ContractExportFormat = "docx" | "pdf";

/** Tải file hợp đồng đã điền từ mẫu (DOCX hoặc PDF). Ném Error tiếng Việt khi server từ chối (vd 501 chưa có mẫu). */
export async function downloadContractExportFile(
  contractId: string,
  format: ContractExportFormat
): Promise<Blob> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(
      `${API_BASE_URL}/contracts/${contractId}/contract-export/file?format=${format}`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} }
    );
  } catch {
    throw new Error("Không kết nối được máy chủ. Vui lòng thử lại.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || `Lỗi tải file (${res.status})`);
  }
  return res.blob();
}

export interface DeleteContractResultDto {
  transactionCode: string;
  itemCount: number;
  paymentCount: number;
}

/** Xóa Đơn hàng (Admin-only, cascade). Ném lỗi 409 tiếng Việt nếu đã có hoa hồng CTV đã chi. */
export function deleteContract(contractId: string): Promise<DeleteContractResultDto> {
  return apiFetch<DeleteContractResultDto>(`/contracts/${contractId}`, {
    method: "DELETE",
  });
}

export interface ContractSignedFileDto {
  id: string;
  originalName: string;
  createdAt: string | null;
}

/** Upload file hợp đồng đã ký (khi Trạng thái hợp đồng chuyển sang "Hoàn thiện bàn giao"). */
export function uploadContractSignedFile(contractId: string, file: File): Promise<ContractSignedFileDto> {
  const formData = new FormData();
  formData.append("file", file);
  return apiFetch<ContractSignedFileDto>(`/contracts/${contractId}/signed-file`, {
    method: "POST",
    body: formData,
  });
}

/** Link xem/tải file hợp đồng đã ký (dùng trực tiếp trong href/window.open, có kèm token qua query không cần — route yêu cầu đăng nhập qua cookie/; nếu dùng Bearer token thì phải fetch blob như dưới). */
export async function fetchContractSignedFileBlob(fileId: string): Promise<Blob> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/contracts/signed-file/${fileId}/view`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new Error("Không kết nối được máy chủ. Vui lòng thử lại.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || `Lỗi tải file (${res.status})`);
  }
  return res.blob();
}

/** Xóa file hợp đồng đã ký (Admin only). */
export function deleteContractSignedFile(fileId: string): Promise<void> {
  return apiFetch<void>(`/contracts/signed-file/${fileId}`, { method: "DELETE" });
}
