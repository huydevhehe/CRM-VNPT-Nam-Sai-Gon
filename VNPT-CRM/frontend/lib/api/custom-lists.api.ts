import { apiFetch, apiFetchRaw } from "./client";

export interface CustomListItem {
  id: string;
  listId: string;
  value: string;
  active: boolean;
  sortOrder: number;
  /** Đơn giá (chưa VAT) — chỉ dùng cho danh mục kiểu bảng giá (vd Gói dịch vụ), null nếu không áp dụng. */
  price: number | null;
  /** Đơn vị tính (vd "gói/tháng", "cái", "lần"), null nếu không áp dụng. */
  unit: string | null;
  /** Chiết khấu (%), null nếu không áp dụng. */
  discountPercent: number | null;
  /** Thuế VAT (%), null nếu không áp dụng. */
  vatPercent: number | null;
  /** Loại hình/đối tượng áp dụng — ghi chú tự do, null nếu không áp dụng. */
  categoryNote: string | null;
}

export interface CustomListItemExtraInput {
  unit?: string | null;
  discountPercent?: number | null;
  vatPercent?: number | null;
  categoryNote?: string | null;
}

export interface CustomList {
  id: string;
  name: string;
  items: CustomListItem[];
}

export function getCustomLists(): Promise<CustomList[]> {
  return apiFetch<CustomList[]>("/custom-lists");
}

export function createCustomList(name: string): Promise<CustomList> {
  return apiFetch<CustomList>("/custom-lists", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function renameCustomList(id: string, name: string): Promise<CustomList> {
  return apiFetch<CustomList>(`/custom-lists/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

export async function deleteCustomList(id: string): Promise<void> {
  await apiFetch<void>(`/custom-lists/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function addCustomListItem(
  listId: string,
  value: string,
  price?: number | null,
  extra?: CustomListItemExtraInput
): Promise<CustomListItem> {
  return apiFetch<CustomListItem>(`/custom-lists/${encodeURIComponent(listId)}/items`, {
    method: "POST",
    body: JSON.stringify({ value, price, ...extra }),
  });
}

export function updateCustomListItem(
  itemId: string,
  input: { value?: string; active?: boolean; price?: number | null } & CustomListItemExtraInput
): Promise<CustomListItem> {
  return apiFetch<CustomListItem>(`/custom-lists/items/${encodeURIComponent(itemId)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function deleteCustomListItem(itemId: string): Promise<void> {
  await apiFetch<void>(`/custom-lists/items/${encodeURIComponent(itemId)}`, { method: "DELETE" });
}

export interface ImportCustomListResult {
  listsCreated: number;
  itemsCreated: number;
  itemsUpdated: number;
  errors: string[];
}

/**
 * Gọi `POST /api/custom-lists/import` (multipart/form-data qua multer) — nhập
 * hàng loạt Gói cước từ Excel (cột: Loại hình, Đối tượng, Gói, Đơn giá, Thuế
 * VAT). Endpoint trả thẳng `{success, listsCreated, ...}` (không bọc trong
 * `data`), nên dùng `apiFetchRaw` thay vì `apiFetch`.
 */
export async function importCustomListExcel(file: File): Promise<ImportCustomListResult> {
  const formData = new FormData();
  formData.append("file", file);

  const payload = await apiFetchRaw<
    ({ success: true } & ImportCustomListResult) | { success: false; message: string } | undefined
  >("/custom-lists/import", {
    method: "POST",
    body: formData,
  });

  if (!payload || payload.success === false) {
    throw new Error((payload as { message?: string } | undefined)?.message || "Import thất bại");
  }

  return payload;
}
