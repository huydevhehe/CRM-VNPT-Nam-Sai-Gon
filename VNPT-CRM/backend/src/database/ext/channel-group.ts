import { query, run } from "../db.js";
import { runMigrationOnce } from "../schema-extensions.js";

/**
 * Nhóm kênh phát triển cấp 1 (khác "Chi tiết kênh" ở `channel_sources`, vốn là
 * danh mục con của Online/Đối tác). Admin tự thêm/ẩn nhóm kênh mới, nhưng 3
 * kênh gắn với logic cứng ở nơi khác (Online/Đối tác cần chọn "Chi tiết kênh",
 * CTV giới thiệu cần chọn Cộng tác viên — xem `channel-source.service.ts`
 * CHANNEL_KIND_BY_CHANNEL/CTV_CHANNEL) được đánh dấu `protected`, không cho
 * đổi tên/ẩn/xóa qua CRUD này để tránh vỡ logic đó.
 */
const PROTECTED_CHANNELS = ["Online", "CTV giới thiệu", "Đối tác"] as const;
const DEFAULT_CHANNELS = ["Online", "CTV giới thiệu", "Khách hàng hiện hữu", "Đối tác", "Chiến dịch"] as const;

export async function applyChannelGroupSchema(): Promise<void> {
  await run(`
    CREATE TABLE IF NOT EXISTS channel_groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      protected BOOLEAN NOT NULL DEFAULT FALSE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT
    )
  `);
  await run("CREATE UNIQUE INDEX IF NOT EXISTS ux_channel_groups_name ON channel_groups(LOWER(name))");

  await runMigrationOnce("channel_groups_seed_v1", async () => {
    const now = new Date().toISOString();
    let order = 1;
    for (const name of DEFAULT_CHANNELS) {
      const exists = await query<{ id: string }>(
        "SELECT id FROM channel_groups WHERE LOWER(name) = LOWER(?)",
        [name]
      );
      if (exists.length) {
        order += 1;
        continue;
      }
      const isProtected = (PROTECTED_CHANNELS as readonly string[]).includes(name);
      await run(
        "INSERT INTO channel_groups (id, name, active, protected, sort_order, created_at) VALUES (?, ?, TRUE, ?, ?, ?)",
        [`CHG-SEED-${order}`, name, isProtected, order, now]
      );
      order += 1;
    }
  });
}
