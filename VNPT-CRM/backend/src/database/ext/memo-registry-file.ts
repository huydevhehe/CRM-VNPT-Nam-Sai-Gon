import { run } from "../db.js";

/** File đính kèm (ảnh/PDF) cho 1 số Tờ trình đã đăng ký — nội dung soạn ngoài CRM, chỉ lưu bản scan/PDF để tra lại. */
export async function applyMemoRegistryFileSchema(): Promise<void> {
  await run(`CREATE TABLE IF NOT EXISTS memo_registry_files (
    id TEXT PRIMARY KEY,
    memo_id TEXT NOT NULL REFERENCES memo_registry(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime TEXT,
    size INTEGER,
    uploaded_by TEXT,
    created_at TEXT
  )`);
  await run("CREATE INDEX IF NOT EXISTS ix_memo_registry_files_memo_id ON memo_registry_files(memo_id)");
}
