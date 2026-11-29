import { Router, Request, Response } from "express";
import { requireAdmin } from "../../middleware/require-role.js";
import { resolveActorName } from "../../middleware/actor.js";
import { run } from "../../database/db.js";
import { ChannelGroupService, ChannelGroupError } from "./channel-group.service.js";

export const channelGroupRouter = Router();
const service = new ChannelGroupService();

function sendError(res: Response, error: any, fallbackStatus = 500) {
  const status = error instanceof ChannelGroupError ? error.status : fallbackStatus;
  res.status(status).json({ success: false, message: error.message });
}

async function audit(req: Request, action: string, details: string): Promise<void> {
  const user = (await resolveActorName(req)) ?? req.user?.id ?? "Hệ thống";
  await run('INSERT INTO audit_logs (id, "user", action, details) VALUES (?, ?, ?, ?)', [
    `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    user,
    action,
    details,
  ]);
}

// GET /api/channel-groups?includeInactive=true
// Mọi nhân viên đăng nhập đều đọc được (để chọn Kênh phát triển); chỉ Admin xem được mục đã ẩn.
channelGroupRouter.get("/", async (req: Request, res: Response) => {
  try {
    const wantInactive = String(req.query.includeInactive ?? "") === "true";
    const data = await service.list({
      includeInactive: wantInactive && req.user?.role === "Admin",
    });
    res.json({ success: true, data });
  } catch (error: any) {
    sendError(res, error, 400);
  }
});

// POST /api/channel-groups — chỉ Admin
channelGroupRouter.post("/", requireAdmin, async (req: Request, res: Response) => {
  try {
    const item = await service.create(req.body ?? {});
    await audit(req, "Thêm nhóm kênh phát triển", `Thêm kênh "${item.name}"`);
    res.status(201).json({ success: true, data: item });
  } catch (error: any) {
    sendError(res, error, 400);
  }
});

// PATCH /api/channel-groups/:id — đổi tên / ẩn-hiện, chỉ Admin
channelGroupRouter.patch("/:id", requireAdmin, async (req: Request, res: Response) => {
  try {
    const item = await service.update(req.params.id, req.body ?? {});
    await audit(req, "Sửa nhóm kênh phát triển", `Cập nhật "${item.name}" (${item.active ? "đang hiện" : "đã ẩn"})`);
    res.json({ success: true, data: item });
  } catch (error: any) {
    sendError(res, error, 400);
  }
});

// DELETE /api/channel-groups/:id — chỉ Admin; đã dùng hoặc bảo vệ thì chuyển sang ẩn/chặn
channelGroupRouter.delete("/:id", requireAdmin, async (req: Request, res: Response) => {
  try {
    const result = await service.remove(req.params.id);
    await audit(req, result.deleted ? "Xóa nhóm kênh phát triển" : "Ẩn nhóm kênh phát triển", result.message);
    res.json({ success: true, data: result, message: result.message });
  } catch (error: any) {
    sendError(res, error, 400);
  }
});
