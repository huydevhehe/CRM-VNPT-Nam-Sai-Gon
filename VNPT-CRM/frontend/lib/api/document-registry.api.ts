import { API_BASE_URL, apiFetch, getToken } from "./client";

export type DocumentRegistryType = "bao-gia" | "de-nghi-thanh-toan" | "to-trinh";

export interface MemoRegistryFileDto {
  id: string;
  originalName: string;
}

export interface DocumentRegistryEntry {
  type: DocumentRegistryType;
  /** id thật của bản ghi — chỉ có ở Tờ trình (dùng để đính kèm/xem file); null ở Báo giá/ĐNTT. */
  id: string | null;
  displayNumber: string;
  docNumber: string;
  issuedAt: string;
  issuedBy: string | null;
  note: string | null;
  file: MemoRegistryFileDto | null;
}

export function getDocumentRegistry(year?: string): Promise<DocumentRegistryEntry[]> {
  const query = year ? `?year=${encodeURIComponent(year)}` : "";
  return apiFetch<DocumentRegistryEntry[]>(`/document-registry${query}`);
}

export interface MemoRegistryEntry {
  id: string;
  year: string;
  docNumber: string;
  note: string | null;
  registeredBy: string | null;
  registeredAt: string;
}

export function registerMemoNumber(input: { docNumber: string; note?: string }): Promise<MemoRegistryEntry> {
  return apiFetch<MemoRegistryEntry>("/document-registry/memos", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** Đính kèm file scan/PDF cho 1 số Tờ trình đã đăng ký. */
export function uploadMemoFile(memoId: string, file: File): Promise<MemoRegistryFileDto> {
  const formData = new FormData();
  formData.append("file", file);
  return apiFetch<MemoRegistryFileDto>(`/document-registry/memos/${memoId}/file`, {
    method: "POST",
    body: formData,
  });
}

/** Xem file đính kèm của Tờ trình (trả về Blob để mở trong tab mới). */
export async function fetchMemoFileBlob(fileId: string): Promise<Blob> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/document-registry/memos/file/${fileId}/view`, {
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
