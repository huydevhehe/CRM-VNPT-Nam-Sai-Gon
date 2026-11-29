import { apiFetch } from "./client";

export interface ChannelGroup {
  id: string;
  name: string;
  active: boolean;
  /** Gắn với logic cố định của hệ thống (Online/Đối tác cần Chi tiết kênh, CTV giới thiệu cần CTV) — không đổi tên/ẩn/xóa được. */
  protected: boolean;
  sortOrder: number;
  /** Số bản ghi đang dùng kênh này; chỉ có khi Admin lấy kèm mục đã ẩn. */
  usageCount?: number;
}

export interface DeleteChannelGroupResult {
  deleted: boolean;
  deactivated: boolean;
  message: string;
}

export function getChannelGroups(options: { includeInactive?: boolean } = {}): Promise<ChannelGroup[]> {
  const qs = options.includeInactive ? "?includeInactive=true" : "";
  return apiFetch<ChannelGroup[]>(`/channel-groups${qs}`);
}

export function createChannelGroup(name: string): Promise<ChannelGroup> {
  return apiFetch<ChannelGroup>("/channel-groups", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function updateChannelGroup(
  id: string,
  input: { name?: string; active?: boolean }
): Promise<ChannelGroup> {
  return apiFetch<ChannelGroup>(`/channel-groups/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

/** Xóa mục: nếu đã được dùng hoặc bảo vệ, server chỉ chuyển sang ẩn (hoặc từ chối) và trả message giải thích. */
export function deleteChannelGroup(id: string): Promise<DeleteChannelGroupResult> {
  return apiFetch<DeleteChannelGroupResult>(`/channel-groups/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
