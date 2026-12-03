import { apiFetch, ApiError } from "./client";
import { ServiceRecord } from "@/lib/crm/types/crm.types";

export interface GetServicesParams {
  staff?: string;
  expiringWithinDays?: number;
}

function buildQuery(params?: GetServicesParams): string {
  if (!params) return "";
  const searchParams = new URLSearchParams();
  if (params.staff) searchParams.set("staff", params.staff);
  if (typeof params.expiringWithinDays === "number") {
    searchParams.set("expiringWithinDays", String(params.expiringWithinDays));
  }
  const query = searchParams.toString();
  return query ? `?${query}` : "";
}

export function getServices(params?: GetServicesParams): Promise<ServiceRecord[]> {
  return apiFetch<ServiceRecord[]>(`/services${buildQuery(params)}`);
}

export function getCustomerServices(customerId: string): Promise<ServiceRecord[]> {
  return apiFetch<ServiceRecord[]>(`/customers/${encodeURIComponent(customerId)}/services`);
}

/** Tra cứu dịch vụ theo Mã thuê bao — dùng cho Đơn hàng "Gia hạn" để tự điền khách hàng. */
export async function findServiceByCode(code: string): Promise<ServiceRecord | null> {
  try {
    return await apiFetch<ServiceRecord>(`/services/by-code/${encodeURIComponent(code)}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export interface CreateServiceInput {
  customerId: string;
  serviceGroup: string;
  serviceName: string;
  packageName?: string;
  serviceCode: string;
  paymentType: string;
  startDate: string;
  expirationDate: string;
  staffName?: string;
  /** Chỉ áp dụng khi tên dịch vụ thuộc "Hóa đơn điện tử". */
  invoicePortalUrl?: string | null;
  invoicePortalUsername?: string | null;
  /** Plaintext nhập từ form; để trống = không đổi (sửa) hoặc không đặt (tạo mới). */
  invoicePortalPassword?: string | null;
}

export function createService(data: CreateServiceInput): Promise<ServiceRecord> {
  return apiFetch<ServiceRecord>("/services", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function updateService(
  id: string,
  patch: Partial<CreateServiceInput>
): Promise<ServiceRecord> {
  return apiFetch<ServiceRecord>(`/services/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function deleteService(id: string): Promise<void> {
  await apiFetch<{ message: string }>(`/services/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export interface InvoiceCredentialRevealDto {
  url: string | null;
  username: string | null;
  password: string | null;
}

/** Chỉ Admin: giải mã mật khẩu hệ thống hóa đơn để xem (ghi audit log phía server). */
export function revealInvoiceCredential(serviceId: string): Promise<InvoiceCredentialRevealDto> {
  return apiFetch<InvoiceCredentialRevealDto>(
    `/services/${encodeURIComponent(serviceId)}/invoice-credential/reveal`
  );
}
