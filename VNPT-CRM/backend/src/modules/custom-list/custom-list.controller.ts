import { Router, Request, Response, NextFunction } from "express";
import multer from "multer";
import { requireAdmin } from "../../middleware/require-role.js";
import { CustomListService, CustomListError } from "./custom-list.service.js";
import { fixMulterFileEncoding } from "../../utils/fix-upload-filename.js";

export const customListRouter = Router();
const service = new CustomListService();

// GET mở cho mọi nhân viên đăng nhập (server.ts gắn requireAuth). Mọi thao tác
// sửa/xóa bên dưới gắn thêm requireAdmin riêng từng route.

function sendError(res: Response, error: any) {
  const status = error instanceof CustomListError ? error.status : 500;
  res.status(status).json({ success: false, message: error.message });
}

const ALLOWED_EXCEL_MIMES = [
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
];
const ALLOWED_EXCEL_EXT = /\.(xlsx|xls)$/i;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req, file, cb) => {
    const isAllowedMime = ALLOWED_EXCEL_MIMES.includes(file.mimetype);
    const isAllowedExt = ALLOWED_EXCEL_EXT.test(file.originalname);
    if (isAllowedMime || isAllowedExt) {
      cb(null, true);
    } else {
      cb(new Error("Chỉ chấp nhận file Excel .xlsx/.xls"));
    }
  },
});

function handleUpload(req: Request, res: Response, next: NextFunction) {
  upload.single("file")(req, res, (err: unknown) => {
    if (err) {
      const message = err instanceof Error ? err.message : "Lỗi upload file";
      res.status(400).json({ success: false, message });
      return;
    }
    fixMulterFileEncoding(req.file);
    next();
  });
}

// GET /api/custom-lists — toàn bộ danh mục tùy biến kèm giá trị bên trong.
customListRouter.get("/", async (_req: Request, res: Response) => {
  try {
    const data = await service.listAll();
    res.json({ success: true, data });
  } catch (error: any) {
    sendError(res, error);
  }
});

// POST /api/custom-lists — tạo danh mục mới. Body: { name }
customListRouter.post("/", requireAdmin, async (req: Request, res: Response) => {
  try {
    const data = await service.createList(req.body?.name);
    res.status(201).json({ success: true, data });
  } catch (error: any) {
    sendError(res, error);
  }
});

// PATCH /api/custom-lists/:id — đổi tên danh mục. Body: { name }
customListRouter.patch("/:id", requireAdmin, async (req: Request, res: Response) => {
  try {
    const data = await service.renameList(req.params.id, req.body?.name);
    res.json({ success: true, data });
  } catch (error: any) {
    sendError(res, error);
  }
});

// DELETE /api/custom-lists/:id — xóa cả danh mục lẫn các giá trị bên trong.
customListRouter.delete("/:id", requireAdmin, async (req: Request, res: Response) => {
  try {
    await service.removeList(req.params.id);
    res.json({ success: true });
  } catch (error: any) {
    sendError(res, error);
  }
});

// POST /api/custom-lists/import — nhập hàng loạt Gói cước từ Excel. Chỉ Admin.
// Cột nhận diện: "Loại hình" (tên danh mục, tự tạo nếu chưa có), "Gói" (tên
// giá trị, trùng tên trong cùng danh mục thì CẬP NHẬT giá/VAT/đối tượng thay
// vì tạo trùng), "Đơn giá", "Thuế VAT", "Đối tượng" (tùy chọn, lưu vào categoryNote).
customListRouter.post(
  "/import",
  requireAdmin,
  handleUpload,
  async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.file) {
        res.status(400).json({ success: false, message: "Vui lòng đính kèm file Excel (.xlsx)" });
        return;
      }
      const result = await service.importExcel(req.file.buffer);
      res.json({ success: true, ...result });
    } catch (error: any) {
      sendError(res, error);
    }
  }
);

// POST /api/custom-lists/:id/items — thêm giá trị vào danh mục.
// Body: { value, price?, unit?, discountPercent?, vatPercent?, categoryNote? }
customListRouter.post("/:id/items", requireAdmin, async (req: Request, res: Response) => {
  try {
    const data = await service.addItem(req.params.id, req.body?.value, req.body?.price, {
      unit: req.body?.unit,
      discountPercent: req.body?.discountPercent,
      vatPercent: req.body?.vatPercent,
      categoryNote: req.body?.categoryNote,
    });
    res.status(201).json({ success: true, data });
  } catch (error: any) {
    sendError(res, error);
  }
});

// PATCH /api/custom-lists/items/:itemId — sửa giá trị/giá/đơn vị/chiết khấu/VAT/loại hình hoặc ẩn/hiện.
// Body: { value?, active?, price?, unit?, discountPercent?, vatPercent?, categoryNote? }
customListRouter.patch("/items/:itemId", requireAdmin, async (req: Request, res: Response) => {
  try {
    const data = await service.updateItem(req.params.itemId, {
      value: req.body?.value,
      active: req.body?.active,
      price: req.body?.price,
      unit: req.body?.unit,
      discountPercent: req.body?.discountPercent,
      vatPercent: req.body?.vatPercent,
      categoryNote: req.body?.categoryNote,
    });
    res.json({ success: true, data });
  } catch (error: any) {
    sendError(res, error);
  }
});

// DELETE /api/custom-lists/items/:itemId — xóa hẳn 1 giá trị.
customListRouter.delete("/items/:itemId", requireAdmin, async (req: Request, res: Response) => {
  try {
    await service.removeItem(req.params.itemId);
    res.json({ success: true });
  } catch (error: any) {
    sendError(res, error);
  }
});
