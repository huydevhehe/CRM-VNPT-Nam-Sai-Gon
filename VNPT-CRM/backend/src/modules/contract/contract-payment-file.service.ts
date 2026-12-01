import { randomUUID } from "crypto";
import path from "path";
import fs from "fs";
import { query, run } from "../../database/db.js";
import { config } from "../../config/index.js";
import { detectDocumentKind } from "../customer/customer-document.service.js";

export class ContractPaymentFileServiceError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 404
  ) {
    super(message);
  }
}

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

const ALLOWED_EXT = /\.(pdf|jpg|jpeg|png)$/i;

const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "application/octet-stream",
]);

function extensionKind(originalname: string): "pdf" | "image" | null {
  const ext = path.extname(originalname).toLowerCase();
  if (ext === ".pdf") return "pdf";
  if (ext === ".jpg" || ext === ".jpeg" || ext === ".png") return "image";
  return null;
}

function detectImageKind(head: Buffer): boolean {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return true;
  if (head.length >= 4 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
    return true;
  }
  return false;
}

export interface UploadFileInput {
  originalname: string;
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export interface ContractPaymentFileDto {
  id: string;
  paymentId: string;
  originalName: string;
  mime: string | null;
  size: number | null;
  uploadedBy: string | null;
  createdAt: string | null;
}

function toDto(row: any): ContractPaymentFileDto {
  return {
    id: row.id,
    paymentId: row.payment_id,
    originalName: row.original_name,
    mime: row.mime ?? null,
    size: row.size !== undefined && row.size !== null ? Number(row.size) : null,
    uploadedBy: row.uploaded_by ?? null,
    createdAt: row.created_at ?? null,
  };
}

/** Ảnh/UNC đính kèm cho 1 lần thu tiền — bắt buộc khi ghi nhận Tạm ứng/Đã thanh toán qua đổi trạng thái thanh toán. */
export class ContractPaymentFileService {
  private dir(paymentId: string): string {
    return path.join(config.uploadDir, "contract-payment-files", paymentId);
  }

  async save(paymentId: string, file: UploadFileInput, uploader: string): Promise<ContractPaymentFileDto> {
    const paymentRows = await query("SELECT id FROM contract_payments WHERE id = ?", [paymentId]);
    if (paymentRows.length === 0) {
      throw new ContractPaymentFileServiceError("Không tìm thấy lần thu tiền", 404);
    }

    if (!file || !file.buffer || !file.originalname) {
      throw new ContractPaymentFileServiceError("Vui lòng chọn file đính kèm (ảnh hoặc UNC)", 400);
    }
    if (file.size > MAX_FILE_SIZE) {
      throw new ContractPaymentFileServiceError("File vượt quá 10 MB", 400);
    }
    if (!ALLOWED_EXT.test(file.originalname)) {
      throw new ContractPaymentFileServiceError("Chỉ chấp nhận file PDF, JPG hoặc PNG", 400);
    }
    if (!ALLOWED_MIME.has(file.mimetype)) {
      throw new ContractPaymentFileServiceError("Định dạng file không hợp lệ (sai MIME)", 400);
    }

    const extKind = extensionKind(file.originalname);
    const head = file.buffer.subarray(0, 4);
    const actualDocKind = detectDocumentKind(head);
    const isValid =
      (extKind === "image" && detectImageKind(head)) || (extKind === "pdf" && actualDocKind === "pdf");
    if (!isValid) {
      throw new ContractPaymentFileServiceError(
        "Nội dung file không khớp định dạng (file có thể đã bị đổi đuôi)",
        400
      );
    }

    const storedName = `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`;
    const dir = this.dir(paymentId);
    fs.mkdirSync(dir, { recursive: true });
    const fullPath = path.join(dir, storedName);
    fs.writeFileSync(fullPath, file.buffer);

    const id = `CPF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      await run(
        `INSERT INTO contract_payment_files (
          id, payment_id, original_name, stored_name, mime, size, uploaded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, paymentId, file.originalname, storedName, file.mimetype, file.size, uploader || null, new Date().toISOString()]
      );
    } catch (error) {
      fs.rmSync(fullPath, { force: true });
      throw error;
    }

    const rows = await query<any>("SELECT * FROM contract_payment_files WHERE id = ?", [id]);
    return toDto(rows[0]);
  }

  async getLatestForPayment(paymentId: string): Promise<ContractPaymentFileDto | null> {
    const rows = await query<any>(
      "SELECT * FROM contract_payment_files WHERE payment_id = ? ORDER BY created_at DESC LIMIT 1",
      [paymentId]
    );
    return rows.length ? toDto(rows[0]) : null;
  }

  async getLatestForPayments(paymentIds: string[]): Promise<Map<string, ContractPaymentFileDto>> {
    if (paymentIds.length === 0) return new Map();
    const placeholders = paymentIds.map(() => "?").join(",");
    const rows = await query<any>(
      `SELECT * FROM contract_payment_files WHERE payment_id IN (${placeholders}) ORDER BY created_at DESC`,
      paymentIds
    );
    const map = new Map<string, ContractPaymentFileDto>();
    for (const row of rows) {
      if (!map.has(row.payment_id)) {
        map.set(row.payment_id, toDto(row));
      }
    }
    return map;
  }

  async getFile(fileId: string): Promise<{ path: string; originalName: string; mime: string | null }> {
    const rows = await query<any>("SELECT * FROM contract_payment_files WHERE id = ?", [fileId]);
    if (rows.length === 0) {
      throw new ContractPaymentFileServiceError("Không tìm thấy file đính kèm", 404);
    }
    const row = rows[0];
    const fullPath = path.join(this.dir(row.payment_id), row.stored_name);
    return { path: fullPath, originalName: row.original_name, mime: row.mime ?? null };
  }
}
