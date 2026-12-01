import { run } from "../db.js";

/**
 * File hợp đồng đã ký (upload khi "Trạng thái hợp đồng" chuyển sang "Hoàn
 * thiện bàn giao") — 1 đơn có thể có nhiều lần upload lại, luôn lấy bản mới
 * nhất để hiển thị ở menu Hợp đồng. Giống hệt pattern `customer_documents`.
 */
export async function applyContractSignedFileSchema(): Promise<void> {
  await run(`
    CREATE TABLE IF NOT EXISTS contract_signed_files (
      id TEXT PRIMARY KEY,
      contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime TEXT,
      size INTEGER,
      uploaded_by TEXT,
      created_at TEXT
    )
  `);
  await run(
    "CREATE INDEX IF NOT EXISTS ix_contract_signed_files_contract_id ON contract_signed_files(contract_id)"
  );
}
