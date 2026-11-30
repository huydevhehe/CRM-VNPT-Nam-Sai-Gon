import { Router, Request, Response, NextFunction } from "express";
import multer from "multer";
import fs from "fs";
import { fixMulterFileEncoding } from "../../utils/fix-upload-filename.js";
import { DocumentRegistryService } from "./document-registry.service.js";
import { MemoRegistryService, MemoRegistryError } from "./memo-registry.service.js";
import { MemoRegistryFileService, MemoRegistryFileServiceError } from "./memo-registry-file.service.js";

export const documentRegistryRouter = Router();

// Toàn bộ /api/document-registry chỉ dành cho Admin (server.ts gắn requireAdmin).

const registryService = new DocumentRegistryService();
const memoService = new MemoRegistryService();
const memoFileService = new MemoRegistryFileService();

function sendError(res: Response, error: any) {
  const status = error instanceof MemoRegistryError ? error.status : 500;
  res.status(status).json({ success: false, message: error.message });
}

function sendFileError(res: Response, error: any) {
  const status = error instanceof MemoRegistryFileServiceError ? error.status : 500;
  res.status(status).json({ success: false, message: error.message });
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

function handleUpload(req: Request, res: Response, next: NextFunction) {
  upload.single("file")(req, res, (err: unknown) => {
    if (err) {
      const message =
        err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE"
          ? "File vượt quá 10 MB"
          : err instanceof Error
            ? err.message
            : "Lỗi upload file";
      res.status(400).json({ success: false, message });
      return;
    }
    fixMulterFileEncoding(req.file);
    next();
  });
}

// GET /api/document-registry?year=2026 — Sổ văn bản: gộp Báo giá + Đề nghị thanh toán + Tờ trình.
documentRegistryRouter.get("/", async (req: Request, res: Response) => {
  try {
    const year = req.query.year ? String(req.query.year) : undefined;
    const data = await registryService.list(year);
    res.json({ success: true, data });
  } catch (error: any) {
    sendError(res, error);
  }
});

// POST /api/document-registry/memos — đăng ký số Tờ trình (nhập tay). Body: { docNumber, note? }
documentRegistryRouter.post("/memos", async (req: Request, res: Response) => {
  try {
    const registeredBy = req.user?.name ?? req.user?.id ?? "Admin";
    const data = await memoService.register({
      docNumber: req.body?.docNumber,
      note: req.body?.note,
      registeredBy,
    });
    res.status(201).json({ success: true, data });
  } catch (error: any) {
    sendError(res, error);
  }
});

// POST /api/document-registry/memos/:id/file — đính kèm file scan/PDF cho 1 số Tờ trình đã đăng ký.
documentRegistryRouter.post("/memos/:id/file", handleUpload, async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ success: false, message: "Vui lòng chọn file để tải lên" });
      return;
    }
    const uploader = req.user?.name ?? req.user?.id ?? "Admin";
    const doc = await memoFileService.save(
      req.params.id,
      {
        originalname: req.file.originalname,
        buffer: req.file.buffer,
        mimetype: req.file.mimetype,
        size: req.file.size,
      },
      uploader
    );
    res.status(201).json({ success: true, data: doc });
  } catch (error: any) {
    sendFileError(res, error);
  }
});

// GET /api/document-registry/memos/file/:fileId/view — xem/tải file đính kèm.
documentRegistryRouter.get("/memos/file/:fileId/view", async (req: Request, res: Response) => {
  try {
    const file = await memoFileService.getFile(req.params.fileId);
    if (!fs.existsSync(file.path)) {
      res.status(404).json({ success: false, message: "Không tìm thấy file trên server" });
      return;
    }
    if (file.mime) {
      res.setHeader("Content-Type", file.mime);
    }
    res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
    res.sendFile(file.path);
  } catch (error: any) {
    sendFileError(res, error);
  }
});
