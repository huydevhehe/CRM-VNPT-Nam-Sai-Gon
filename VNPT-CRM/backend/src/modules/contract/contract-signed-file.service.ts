import { randomUUID } from "crypto";
import path from "path";
import fs from "fs";
import { query, run } from "../../database/db.js";
import { config } from "../../config/index.js";
import { detectDocumentKind } from "../customer/customer-document.service.js";

export class ContractSignedFileServiceError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 404
  ) {
    super(message);
  }
}

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

const ALLOWED_EXT = /\.(pdf|docx|doc|jpg|jpeg|png)$/i;

const ALLOWED_MIME = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
  "application/octet-stream",
]);

function extensionKind(originalname: string): "pdf" | "docx" | "doc" | "image" | null {
  const ext = path.extname(originalname).toLowerCase();
  if (ext === ".pdf") return "pdf";
  if (ext === ".docx") return "docx";
  if (ext === ".doc") return "doc";
  if (ext === ".jpg" || ext === ".jpeg" || ext === ".png") return "image";
  return null;
}

function detectImageKind(head: Buffer): boolean {
  // JPEG: FF D8 FF ; PNG: 89 50 4E 47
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

export interface ContractSignedFileDto {
  id: string;
  contractId: string;
  originalName: string;
  mime: string | null;
  size: number | null;
  uploadedBy: string | null;
  createdAt: string | null;
}

function toDto(row: any): ContractSignedFileDto {
  return {
    id: row.id,
    contractId: row.contract_id,
    originalName: row.original_name,
    mime: row.mime ?? null,
    size: row.size !== undefined && row.size !== null ? Number(row.size) : null,
    uploadedBy: row.uploaded_by ?? null,
    createdAt: row.created_at ?? null,
  };
}

export class ContractSignedFileService {
  private dir(contractId: string): string {
    return path.join(config.uploadDir, "contract-signed-files", contractId);
  }

  async save(contractId: string, file: UploadFileInput, uploader: string): Promise<ContractSignedFileDto> {
    const contractRows = await query("SELECT id FROM contracts WHERE id = ?", [contractId]);
    if (contractRows.length === 0) {
      throw new ContractSignedFileServiceError("Không tìm thấy đơn hàng", 404);
    }

    if (!file || !file.buffer || !file.originalname) {
      throw new ContractSignedFileServiceError("Vui lòng chọn file để tải lên", 400);
    }
    if (file.size > MAX_FILE_SIZE) {
      throw new ContractSignedFileServiceError("File vượt quá 10 MB", 400);
    }
    if (!ALLOWED_EXT.test(file.originalname)) {
      throw new ContractSignedFileServiceError("Chỉ chấp nhận file PDF, DOC, DOCX, JPG hoặc PNG", 400);
    }
    if (!ALLOWED_MIME.has(file.mimetype)) {
      throw new ContractSignedFileServiceError("Định dạng file không hợp lệ (sai MIME)", 400);
    }

    const extKind = extensionKind(file.originalname);
    const head = file.buffer.subarray(0, 4);
    const actualDocKind = detectDocumentKind(head);
    const isValid =
      (extKind === "image" && detectImageKind(head)) ||
      (extKind !== "image" && actualDocKind === extKind);
    if (!isValid) {
      throw new ContractSignedFileServiceError(
        "Nội dung file không khớp định dạng (file có thể đã bị đổi đuôi)",
        400
      );
    }

    const storedName = `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`;
    const dir = this.dir(contractId);
    fs.mkdirSync(dir, { recursive: true });
    const fullPath = path.join(dir, storedName);
    fs.writeFileSync(fullPath, file.buffer);

    const id = `CSF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      await run(
        `INSERT INTO contract_signed_files (
          id, contract_id, original_name, stored_name, mime, size, uploaded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, contractId, file.originalname, storedName, file.mimetype, file.size, uploader || null, new Date().toISOString()]
      );
    } catch (error) {
      fs.rmSync(fullPath, { force: true });
      throw error;
    }

    const rows = await query<any>("SELECT * FROM contract_signed_files WHERE id = ?", [id]);
    return toDto(rows[0]);
  }

  /** Bản mới nhất đã upload cho 1 đơn (hiển thị ở menu Hợp đồng) — null nếu chưa có. */
  async getLatestForContract(contractId: string): Promise<ContractSignedFileDto | null> {
    const rows = await query<any>(
      "SELECT * FROM contract_signed_files WHERE contract_id = ? ORDER BY created_at DESC LIMIT 1",
      [contractId]
    );
    return rows.length ? toDto(rows[0]) : null;
  }

  async getLatestForContracts(contractIds: string[]): Promise<Map<string, ContractSignedFileDto>> {
    if (contractIds.length === 0) return new Map();
    const placeholders = contractIds.map(() => "?").join(",");
    const rows = await query<any>(
      `SELECT * FROM contract_signed_files WHERE contract_id IN (${placeholders}) ORDER BY created_at DESC`,
      contractIds
    );
    const map = new Map<string, ContractSignedFileDto>();
    for (const row of rows) {
      if (!map.has(row.contract_id)) {
        map.set(row.contract_id, toDto(row));
      }
    }
    return map;
  }

  async getFile(fileId: string): Promise<{ path: string; originalName: string; mime: string | null }> {
    const rows = await query<any>("SELECT * FROM contract_signed_files WHERE id = ?", [fileId]);
    if (rows.length === 0) {
      throw new ContractSignedFileServiceError("Không tìm thấy file hợp đồng", 404);
    }
    const row = rows[0];
    const fullPath = path.join(this.dir(row.contract_id), row.stored_name);
    return { path: fullPath, originalName: row.original_name, mime: row.mime ?? null };
  }

  async remove(fileId: string): Promise<void> {
    const rows = await query<any>("SELECT * FROM contract_signed_files WHERE id = ?", [fileId]);
    if (rows.length === 0) {
      throw new ContractSignedFileServiceError("Không tìm thấy file hợp đồng", 404);
    }
    const row = rows[0];
    const fullPath = path.join(this.dir(row.contract_id), row.stored_name);
    await run("DELETE FROM contract_signed_files WHERE id = ?", [fileId]);
    fs.rmSync(fullPath, { force: true });
  }
}
