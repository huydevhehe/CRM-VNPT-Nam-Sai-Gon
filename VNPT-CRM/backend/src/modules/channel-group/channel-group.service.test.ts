import { test } from "node:test";
import assert from "node:assert/strict";

const { initDatabase, run } = await import("../../database/db.js");
const { ChannelGroupService, ChannelGroupError } = await import("./channel-group.service.js");

await initDatabase();

function uid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

test("seed data: 5 kênh mặc định tồn tại, 3 kênh gắn logic cứng được đánh dấu protected", async () => {
  const service = new ChannelGroupService();
  const all = await service.list({ includeInactive: true });
  const byName = new Map(all.map((c) => [c.name, c]));

  assert.ok(byName.get("Online")?.protected);
  assert.ok(byName.get("CTV giới thiệu")?.protected);
  assert.ok(byName.get("Đối tác")?.protected);
  assert.equal(byName.get("Khách hàng hiện hữu")?.protected, false);
  assert.equal(byName.get("Chiến dịch")?.protected, false);
});

test("create: thêm kênh mới, trùng tên (không phân biệt hoa thường) bị từ chối 409", async () => {
  const service = new ChannelGroupService();
  const name = `Kênh Test ${uid()}`;
  const created = await service.create({ name });
  assert.equal(created.name, name);
  assert.equal(created.active, true);
  assert.equal(created.protected, false);

  await assert.rejects(
    () => service.create({ name: name.toUpperCase() }),
    (err: unknown) => err instanceof ChannelGroupError && err.status === 409
  );
});

test("isActiveName: đúng tên đang active -> true; sai tên hoặc đã ẩn -> false", async () => {
  const service = new ChannelGroupService();
  const name = `Kênh Active ${uid()}`;
  const created = await service.create({ name });

  assert.equal(await service.isActiveName(name), true);
  assert.equal(await service.isActiveName(name.toLowerCase()), true);
  assert.equal(await service.isActiveName(`Không tồn tại ${uid()}`), false);

  await service.update(created.id, { active: false });
  assert.equal(await service.isActiveName(name), false);
});

test("update: kênh protected (Online) không đổi tên/ẩn được", async () => {
  const service = new ChannelGroupService();
  const all = await service.list({ includeInactive: true });
  const online = all.find((c) => c.name === "Online")!;

  await assert.rejects(
    () => service.update(online.id, { name: "Online Mới" }),
    (err: unknown) => err instanceof ChannelGroupError && err.status === 400
  );
  await assert.rejects(
    () => service.update(online.id, { active: false }),
    (err: unknown) => err instanceof ChannelGroupError && err.status === 400
  );
});

test("remove: kênh protected không xóa được; kênh chưa dùng thì xóa hẳn; kênh đã dùng chỉ ẩn", async () => {
  const service = new ChannelGroupService();

  const all = await service.list({ includeInactive: true });
  const online = all.find((c) => c.name === "Online")!;
  await assert.rejects(
    () => service.remove(online.id),
    (err: unknown) => err instanceof ChannelGroupError && err.status === 400
  );

  const unusedName = `Kênh Chưa Dùng ${uid()}`;
  const unused = await service.create({ name: unusedName });
  const removed = await service.remove(unused.id);
  assert.equal(removed.deleted, true);
  assert.equal(removed.deactivated, false);
  assert.equal(await service.getById(unused.id), null);

  const usedName = `Kênh Đã Dùng ${uid()}`;
  const used = await service.create({ name: usedName });
  const custId = `KH-CHANNELGROUP-TEST-${uid()}`;
  await run(
    `INSERT INTO customers (id, name, type, customer_group, sales_channel) VALUES (?, ?, ?, ?, ?)`,
    [custId, "KH test channel group", "Doanh nghiệp", "Tự phát triển", usedName]
  );
  const result = await service.remove(used.id);
  assert.equal(result.deleted, false);
  assert.equal(result.deactivated, true);
  const stillThere = await service.getById(used.id);
  assert.ok(stillThere);
  assert.equal(stillThere!.active, false);
});
