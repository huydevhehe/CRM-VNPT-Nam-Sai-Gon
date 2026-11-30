import { run } from "../db.js";

/** File đính kèm (ảnh/UNC) bắt buộc khi ghi nhận Tạm ứng/Đã thanh toán qua đổi trạng thái thanh toán. */
export async function applyContractPaymentFileSchema(): Promise<void> {
  await run(`CREATE TABLE IF NOT EXISTS contract_payment_files (
    id TEXT PRIMARY KEY,
    payment_id TEXT NOT NULL REFERENCES contract_payments(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime TEXT,
    size INTEGER,
    uploaded_by TEXT,
    created_at TEXT
  )`);
  await run(
    "CREATE INDEX IF NOT EXISTS ix_contract_payment_files_payment_id ON contract_payment_files(payment_id)"
  );
}
