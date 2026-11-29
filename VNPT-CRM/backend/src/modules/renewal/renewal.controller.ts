import { Router, Request, Response, NextFunction } from "express";
import multer from "multer";
import { requireAuth } from "../../middleware/require-auth.js";
import { requireAdmin } from "../../middleware/require-role.js";
import { resolveActorName } from "../../middleware/actor.js";
import { ROLES } from "../../constants/org.js";
import { HttpError } from "../auth/auth.service.js";
import { RenewalService } from "./renewal.service.js";
import { fixMulterFileEncoding } from "../../utils/fix-upload-filename.js";

/** Giá trị chắc chắn không khớp bất kỳ `staff_name` nào — dùng khi không xác định được tên nhân viên hiện tại. */
const NO_MATCH_STAFF = "\u0000__NO_STAFF__\u0000";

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

export const renewalRouter = Router();
const renewalService = new RenewalService();

// GET /api/renewals
// Không phải Admin: ép staff = tên của người gọi (ép ở tầng API, không chỉ
// ẩn ở UI) — tham số `?staff=...` của client bị bỏ qua hoàn toàn.
renewalRouter.get("/", requireAuth, async (req: Request, res: Response) => {
  try {
    const { cohort, status } = req.query;
    let staffFilter = req.query.staff as string | undefined;
    if (req.user?.role !== ROLES.ADMIN) {
      staffFilter = (await resolveActorName(req)) ?? NO_MATCH_STAFF;
    }
    const renewals = await renewalService.getAll({
      cohort: cohort as string,
      staff: staffFilter,
      status: status as string,
    });
    res.json({ success: true, data: renewals });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/renewals/import — chỉ Admin
renewalRouter.post("/import", requireAuth, requireAdmin, handleUpload, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.file) {
      res.status(400).json({ success: false, message: "Vui lòng đính kèm file Excel (.xlsx)" });
      return;
    }

    const cohort = (req.body.cohort as string) || "THÁNG T";
    const operator = req.user?.name ?? req.user?.id ?? "Admin";

    const result = await renewalService.importExcel(req.file.buffer, cohort, operator);
    res.json({ success: true, ...result });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/renewals/rollover — chuyển kỳ: T cũ -> T+1 (quá hạn), T-1 (chuẩn bị trước) -> T mới. Chỉ Admin.
renewalRouter.post("/rollover", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const operator = req.user?.name ?? req.user?.id ?? "Admin";
    const result = await renewalService.rolloverPeriod(operator);
    res.json({ success: true, ...result });
  } catch (error: any) {
    const statusCode = error instanceof HttpError ? error.status : 400;
    res.status(statusCode).json({ success: false, message: error.message });
  }
});

// DELETE /api/renewals?cohort=... — xóa cả đợt (upload nhầm, cần xóa sạch để nhập lại). Chỉ Admin.
renewalRouter.delete("/", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const cohort = req.query.cohort as string;
    if (!cohort) {
      res.status(400).json({ success: false, message: "Thiếu tham số đợt (cohort)" });
      return;
    }
    const operator = req.user?.name ?? req.user?.id ?? "Admin";
    const removedCount = await renewalService.removeByCohort(cohort, operator);
    res.json({ success: true, removedCount });
  } catch (error: any) {
    const statusCode = error instanceof HttpError ? error.status : 400;
    res.status(statusCode).json({ success: false, message: error.message });
  }
});

// DELETE /api/renewals/:id — xóa 1 bản ghi gia hạn. Chỉ Admin.
renewalRouter.delete("/:id", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const operator = req.user?.name ?? req.user?.id ?? "Admin";
    await renewalService.remove(req.params.id, operator);
    res.json({ success: true });
  } catch (error: any) {
    const statusCode = error instanceof HttpError ? error.status : 400;
    res.status(statusCode).json({ success: false, message: error.message });
  }
});

// PATCH /api/renewals/:id/status
renewalRouter.patch("/:id/status", requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    if (req.user?.role !== ROLES.ADMIN) {
      const existing = await renewalService.getById(id);
      const actorName = await resolveActorName(req);
      if (!existing || existing.staff_name.trim() !== (actorName ?? "").trim()) {
        res.status(403).json({ success: false, message: "Bạn chỉ được xử lý dữ liệu của mình" });
        return;
      }
    }
    const { status, failureReason } = req.body;
    const operator = req.user?.name ?? req.user?.id ?? "Admin";
    const result = await renewalService.updateStatus(id, status, failureReason, operator);
    res.json(result);
  } catch (error: any) {
    const statusCode = error instanceof HttpError ? error.status : 400;
    res.status(statusCode).json({ success: false, message: error.message });
  }
});

// PATCH /api/renewals/:id/dates — Admin sửa tay ngày hết hạn / ngày gia hạn thành công
renewalRouter.patch("/:id/dates", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { expiryDate, renewedAt } = req.body ?? {};
    const updated = await renewalService.updateDates(id, { expiryDate, renewedAt });
    res.json({ success: true, data: updated });
  } catch (error: any) {
    const statusCode = error instanceof HttpError ? error.status : 400;
    res.status(statusCode).json({ success: false, message: error.message });
  }
});

