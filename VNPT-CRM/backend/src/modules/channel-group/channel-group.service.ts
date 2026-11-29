import { query, run } from "../../database/db.js";

export class ChannelGroupError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 404 | 409
  ) {
    super(message);
  }
}

export interface ChannelGroupDto {
  id: string;
  name: string;
  active: boolean;
  protected: boolean;
  sortOrder: number;
  /** Số bản ghi (Lead, Đơn hàng, Khách hàng) đang dùng tên kênh này; chỉ có khi includeInactive. */
  usageCount?: number;
}

interface ChannelGroupRow {
  id: string;
  name: string;
  active: boolean;
  protected: boolean;
  sort_order: number;
}

function toDto(row: ChannelGroupRow, usageCount?: number): ChannelGroupDto {
  const dto: ChannelGroupDto = {
    id: row.id,
    name: row.name,
    active: row.active,
    protected: row.protected,
    sortOrder: Number(row.sort_order),
  };
  if (usageCount !== undefined) {
    dto.usageCount = usageCount;
  }
  return dto;
}

function normalizeName(value: unknown): string {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!name) {
    throw new ChannelGroupError("Tên kênh không được để trống", 400);
  }
  if (name.length > 100) {
    throw new ChannelGroupError("Tên kênh tối đa 100 ký tự", 400);
  }
  return name;
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "23505";
}

/** Mỗi bảng dùng kênh phát triển lưu luôn tên (không qua id) nên đếm theo tên, không theo FK. */
const USAGE_TABLES = ["leads", "contracts", "customers"] as const;

async function usageCounts(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const table of USAGE_TABLES) {
    const column = table === "customers" ? "sales_channel" : "channel";
    const rows = await query<{ name: string; total: string }>(
      `SELECT ${column} AS name, COUNT(*) AS total FROM ${table}
       WHERE ${column} IS NOT NULL AND ${column} <> '' GROUP BY ${column}`
    );
    for (const r of rows) {
      counts.set(r.name, (counts.get(r.name) ?? 0) + Number(r.total));
    }
  }
  return counts;
}

export class ChannelGroupService {
  async list(options: { includeInactive?: boolean } = {}): Promise<ChannelGroupDto[]> {
    const where = options.includeInactive ? "" : "WHERE active = TRUE";
    const rows = await query<ChannelGroupRow>(
      `SELECT * FROM channel_groups ${where} ORDER BY sort_order, LOWER(name)`
    );
    if (!options.includeInactive) {
      return rows.map((r) => toDto(r));
    }
    const counts = await usageCounts();
    return rows.map((r) => toDto(r, counts.get(r.name) ?? 0));
  }

  async getById(id: string): Promise<ChannelGroupDto | null> {
    const rows = await query<ChannelGroupRow>("SELECT * FROM channel_groups WHERE id = ?", [id]);
    return rows.length ? toDto(rows[0]) : null;
  }

  /** Kênh đang active theo đúng tên (dùng để validate `channel` ở customer/lead/đơn hàng). */
  async isActiveName(name: string): Promise<boolean> {
    const rows = await query<{ id: string }>(
      "SELECT id FROM channel_groups WHERE active = TRUE AND LOWER(name) = LOWER(?)",
      [name]
    );
    return rows.length > 0;
  }

  async create(input: { name?: unknown }): Promise<ChannelGroupDto> {
    const name = normalizeName(input.name);
    const max = await query<{ max: number | null }>("SELECT MAX(sort_order) AS max FROM channel_groups");
    const sortOrder = Number(max[0]?.max ?? 0) + 1;
    const id = `CHG-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    try {
      await run(
        "INSERT INTO channel_groups (id, name, active, protected, sort_order, created_at) VALUES (?, ?, TRUE, FALSE, ?, ?)",
        [id, name, sortOrder, new Date().toISOString()]
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ChannelGroupError(`Kênh "${name}" đã có trong danh mục`, 409);
      }
      throw error;
    }
    return (await this.getById(id))!;
  }

  async update(id: string, input: { name?: unknown; active?: unknown }): Promise<ChannelGroupDto> {
    const existing = await query<ChannelGroupRow>("SELECT * FROM channel_groups WHERE id = ?", [id]);
    if (!existing.length) {
      throw new ChannelGroupError("Không tìm thấy kênh trong danh mục", 404);
    }
    if (existing[0].protected) {
      throw new ChannelGroupError(
        `Kênh "${existing[0].name}" gắn với logic cố định của hệ thống, không đổi tên/ẩn được`,
        400
      );
    }

    const sets: string[] = [];
    const params: unknown[] = [];
    if (input.name !== undefined) {
      sets.push("name = ?");
      params.push(normalizeName(input.name));
    }
    if (input.active !== undefined) {
      if (typeof input.active !== "boolean") {
        throw new ChannelGroupError("Trạng thái ẩn/hiện phải là true hoặc false", 400);
      }
      sets.push("active = ?");
      params.push(input.active);
    }
    if (!sets.length) {
      throw new ChannelGroupError("Không có thông tin cần cập nhật", 400);
    }
    try {
      await run(`UPDATE channel_groups SET ${sets.join(", ")} WHERE id = ?`, [...params, id]);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ChannelGroupError("Tên kênh này đã có trong danh mục", 409);
      }
      throw error;
    }
    return (await this.getById(id))!;
  }

  /** Kênh bảo vệ hoặc đã dùng thì chỉ ẩn; chưa dùng và không bảo vệ thì xóa hẳn. */
  async remove(id: string): Promise<{ deleted: boolean; deactivated: boolean; message: string }> {
    const existing = await query<ChannelGroupRow>("SELECT * FROM channel_groups WHERE id = ?", [id]);
    if (!existing.length) {
      throw new ChannelGroupError("Không tìm thấy kênh trong danh mục", 404);
    }
    const row = existing[0];
    if (row.protected) {
      throw new ChannelGroupError(
        `Kênh "${row.name}" gắn với logic cố định của hệ thống, không xóa/ẩn được`,
        400
      );
    }
    const used = (await usageCounts()).get(row.name) ?? 0;
    if (used > 0) {
      await run("UPDATE channel_groups SET active = FALSE WHERE id = ?", [id]);
      return {
        deleted: false,
        deactivated: true,
        message: `Kênh "${row.name}" đang được ${used} bản ghi dùng nên chỉ ẩn, không xóa hẳn`,
      };
    }
    await run("DELETE FROM channel_groups WHERE id = ?", [id]);
    return { deleted: true, deactivated: false, message: `Đã xóa kênh "${row.name}"` };
  }
}
