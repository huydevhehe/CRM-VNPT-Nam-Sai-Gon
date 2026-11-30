import { randomUUID } from "crypto";
import path from "path";
import fs from "fs";
import { query, run } from "../../database/db.js";
import { config } from "../../config/index.js";
import { detectDocumentKind } from "../customer/customer-document.service.js";

export class MemoRegistryFileServiceError extends Error {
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

export interface MemoRegistryFileDto {
  id: string;
  memoId: string;
  originalName: string;
  mime: string | null;
  size: number | null;
  uploadedBy: string | null;
  createdAt: string | null;
}

function toDto(row: any): MemoRegistryFileDto {
  return {
    id: row.id,
    memoId: row.memo_id,
    originalName: row.original_name,
    mime: row.mime ?? null,
    size: row.size !== undefined && row.size !== null ? Number(row.size) : null,
    uploadedBy: row.uploaded_by ?? null,
    createdAt: row.created_at ?? null,
  };
}

/** File scan/PDF đính kèm cho 1 số Tờ trình đã đăng ký (nội dung Tờ trình soạn ngoài CRM). */
export class MemoRegistryFileService {
  private dir(memoId: string): string {
    return path.join(config.uploadDir, "memo-registry-files", memoId);
  }

  async save(memoId: string, file: UploadFileInput, uploader: string): Promise<MemoRegistryFileDto> {
    const memoRows = await query("SELECT id FROM memo_registry WHERE id = ?", [memoId]);
    if (memoRows.length === 0) {
      throw new MemoRegistryFileServiceError("Không tìm thấy số tờ trình", 404);
    }

    if (!file || !file.buffer || !file.originalname) {
      throw new MemoRegistryFileServiceError("Vui lòng chọn file để tải lên", 400);
    }
    if (file.size > MAX_FILE_SIZE) {
      throw new MemoRegistryFileServiceError("File vượt quá 10 MB", 400);
    }
    if (!ALLOWED_EXT.test(file.originalname)) {
      throw new MemoRegistryFileServiceError("Chỉ chấp nhận file PDF, JPG hoặc PNG", 400);
    }
    if (!ALLOWED_MIME.has(file.mimetype)) {
      throw new MemoRegistryFileServiceError("Định dạng file không hợp lệ (sai MIME)", 400);
    }

    const extKind = extensionKind(file.originalname);
    const head = file.buffer.subarray(0, 4);
    const actualDocKind = detectDocumentKind(head);
    const isValid =
      (extKind === "image" && detectImageKind(head)) || (extKind === "pdf" && actualDocKind === "pdf");
    if (!isValid) {
      throw new MemoRegistryFileServiceError(
        "Nội dung file không khớp định dạng (file có thể đã bị đổi đuôi)",
        400
      );
    }

    const storedName = `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`;
    const dir = this.dir(memoId);
    fs.mkdirSync(dir, { recursive: true });
    const fullPath = path.join(dir, storedName);
    fs.writeFileSync(fullPath, file.buffer);

    const id = `MRF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      await run(
        `INSERT INTO memo_registry_files (
          id, memo_id, original_name, stored_name, mime, size, uploaded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, memoId, file.originalname, storedName, file.mimetype, file.size, uploader || null, new Date().toISOString()]
      );
    } catch (error) {
      fs.rmSync(fullPath, { force: true });
      throw error;
    }

    const rows = await query<any>("SELECT * FROM memo_registry_files WHERE id = ?", [id]);
    return toDto(rows[0]);
  }

  async getLatestForMemo(memoId: string): Promise<MemoRegistryFileDto | null> {
    const rows = await query<any>(
      "SELECT * FROM memo_registry_files WHERE memo_id = ? ORDER BY created_at DESC LIMIT 1",
      [memoId]
    );
    return rows.length ? toDto(rows[0]) : null;
  }

  async getLatestForMemos(memoIds: string[]): Promise<Map<string, MemoRegistryFileDto>> {
    if (memoIds.length === 0) return new Map();
    const placeholders = memoIds.map(() => "?").join(",");
    const rows = await query<any>(
      `SELECT * FROM memo_registry_files WHERE memo_id IN (${placeholders}) ORDER BY created_at DESC`,
      memoIds
    );
    const map = new Map<string, MemoRegistryFileDto>();
    for (const row of rows) {
      if (!map.has(row.memo_id)) {
        map.set(row.memo_id, toDto(row));
      }
    }
    return map;
  }

  async getFile(fileId: string): Promise<{ path: string; originalName: string; mime: string | null }> {
    const rows = await query<any>("SELECT * FROM memo_registry_files WHERE id = ?", [fileId]);
    if (rows.length === 0) {
      throw new MemoRegistryFileServiceError("Không tìm thấy file đính kèm", 404);
    }
    const row = rows[0];
    const fullPath = path.join(this.dir(row.memo_id), row.stored_name);
    return { path: fullPath, originalName: row.original_name, mime: row.mime ?? null };
  }
}
