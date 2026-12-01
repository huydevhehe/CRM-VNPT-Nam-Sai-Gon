import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { initDatabase, run } from "../../database/db.js";
import { applySchemaExtensions } from "../../database/schema-extensions.js";
import { CustomListService, CustomListError } from "./custom-list.service.js";

await initDatabase();
await applySchemaExtensions();

const service = new CustomListService();

async function resetTestData() {
  await run("DELETE FROM custom_list_items");
  await run("DELETE FROM custom_lists");
}

test("createList tạo danh mục mới, chặn trùng tên", async () => {
  await resetTestData();
  const list = await service.createList("Kênh bán");
  assert.equal(list.name, "Kênh bán");
  assert.deepEqual(list.items, []);

  await assert.rejects(
    () => service.createList("Kênh bán"),
    (err: unknown) => {
      assert.ok(err instanceof CustomListError);
      assert.equal((err as CustomListError).status, 409);
      return true;
    }
  );
});

test("createList chặn tên rỗng", async () => {
  await resetTestData();
  await assert.rejects(
    () => service.createList("   "),
    (err: unknown) => {
      assert.ok(err instanceof CustomListError);
      assert.equal((err as CustomListError).status, 400);
      return true;
    }
  );
});

test("addItem thêm giá trị vào danh mục, chặn trùng, giữ thứ tự tăng dần", async () => {
  await resetTestData();
  const list = await service.createList("Kênh bán");

  const first = await service.addItem(list.id, "Online");
  const second = await service.addItem(list.id, "Đại lý");
  assert.equal(first.sortOrder, 1);
  assert.equal(second.sortOrder, 2);
  assert.equal(first.active, true);

  await assert.rejects(
    () => service.addItem(list.id, "Online"),
    (err: unknown) => {
      assert.ok(err instanceof CustomListError);
      assert.equal((err as CustomListError).status, 409);
      return true;
    }
  );

  await assert.rejects(
    () => service.addItem("CLIST-not-found", "X"),
    (err: unknown) => {
      assert.ok(err instanceof CustomListError);
      assert.equal((err as CustomListError).status, 404);
      return true;
    }
  );
});

test("addItem/updateItem: price tùy chọn — nhập số hợp lệ, chặn số âm, có thể xóa về null", async () => {
  await resetTestData();
  const list = await service.createList("Gói dịch vụ Internet/Fiber");

  const withPrice = await service.addItem(list.id, "Fiber Xtra 2", 500000);
  assert.equal(withPrice.price, 500000);

  const withoutPrice = await service.addItem(list.id, "Fiber Xtra 3");
  assert.equal(withoutPrice.price, null);

  await assert.rejects(
    () => service.addItem(list.id, "Fiber Xtra 4", -1000),
    (err: unknown) => {
      assert.ok(err instanceof CustomListError);
      assert.equal((err as CustomListError).status, 400);
      return true;
    }
  );

  const updated = await service.updateItem(withoutPrice.id, { price: 700000 });
  assert.equal(updated.price, 700000);

  const cleared = await service.updateItem(updated.id, { price: null });
  assert.equal(cleared.price, null);
});

test("addItem/updateItem: unit/discountPercent/vatPercent/categoryNote tùy chọn, chặn % ngoài 0-100", async () => {
  await resetTestData();
  const list = await service.createList("Gói dịch vụ Internet/Fiber");

  const full = await service.addItem(list.id, "Fiber Xtra 2", 500000, {
    unit: "gói/tháng",
    discountPercent: 10,
    vatPercent: 8,
    categoryNote: "Hộ gia đình",
  });
  assert.equal(full.unit, "gói/tháng");
  assert.equal(full.discountPercent, 10);
  assert.equal(full.vatPercent, 8);
  assert.equal(full.categoryNote, "Hộ gia đình");

  const bare = await service.addItem(list.id, "Fiber Xtra 3");
  assert.equal(bare.unit, null);
  assert.equal(bare.discountPercent, null);
  assert.equal(bare.vatPercent, null);
  assert.equal(bare.categoryNote, null);

  await assert.rejects(
    () => service.addItem(list.id, "Fiber Xtra 4", 100000, { vatPercent: 150 }),
    (err: unknown) => {
      assert.ok(err instanceof CustomListError);
      assert.equal((err as CustomListError).status, 400);
      return true;
    }
  );

  const updated = await service.updateItem(bare.id, { unit: "cái", discountPercent: 5, vatPercent: 10 });
  assert.equal(updated.unit, "cái");
  assert.equal(updated.discountPercent, 5);
  assert.equal(updated.vatPercent, 10);

  const cleared = await service.updateItem(updated.id, { unit: null, discountPercent: null });
  assert.equal(cleared.unit, null);
  assert.equal(cleared.discountPercent, null);
  assert.equal(cleared.vatPercent, 10);
});

test("updateItem sửa giá trị hoặc ẩn/hiện", async () => {
  await resetTestData();
  const list = await service.createList("Kênh bán");
  const item = await service.addItem(list.id, "Online");

  const renamed = await service.updateItem(item.id, { value: "Online mới" });
  assert.equal(renamed.value, "Online mới");

  const hidden = await service.updateItem(item.id, { active: false });
  assert.equal(hidden.active, false);

  await assert.rejects(
    () => service.updateItem(item.id, { active: "yes" as unknown as boolean }),
    (err: unknown) => {
      assert.ok(err instanceof CustomListError);
      assert.equal((err as CustomListError).status, 400);
      return true;
    }
  );
});

test("removeItem xóa hẳn 1 giá trị", async () => {
  await resetTestData();
  const list = await service.createList("Kênh bán");
  const item = await service.addItem(list.id, "Online");

  await service.removeItem(item.id);
  const after = await service.getList(list.id);
  assert.equal(after?.items.length, 0);

  await assert.rejects(
    () => service.removeItem(item.id),
    (err: unknown) => {
      assert.ok(err instanceof CustomListError);
      assert.equal((err as CustomListError).status, 404);
      return true;
    }
  );
});

test("removeList xóa cả danh mục lẫn các giá trị bên trong", async () => {
  await resetTestData();
  const list = await service.createList("Kênh bán");
  await service.addItem(list.id, "Online");

  await service.removeList(list.id);
  assert.equal(await service.getList(list.id), null);

  const all = await service.listAll();
  assert.equal(all.length, 0);
});

function buildExcel(rows: Record<string, unknown>[]): Buffer {
  const sheet = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "Sheet1");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

test("importExcel: tự tạo danh mục theo Loại hình, thêm Gói kèm giá/VAT/đối tượng", async () => {
  await resetTestData();
  const buffer = buildExcel([
    { "Loại hình": "Internet Wifi VNPT", "Đối tượng": "Doanh nghiệp", Gói: "Fiber Xtra 2", "Đơn giá": 500000, "Thuế VAT": 10 },
    { "Loại hình": "Internet Wifi VNPT", "Đối tượng": "Cá nhân", Gói: "HomeSpray", "Đơn giá": 250000, "Thuế VAT": 8 },
    { "Loại hình": "VNPT BHXH", "Đối tượng": "Doanh nghiệp", Gói: "VNPT-VAN 10 - 18 tháng", "Đơn giá": 200000, "Thuế VAT": 8 },
  ]);

  const result = await service.importExcel(buffer);
  assert.equal(result.listsCreated, 2);
  assert.equal(result.itemsCreated, 3);
  assert.equal(result.itemsUpdated, 0);
  assert.deepEqual(result.errors, []);

  const all = await service.listAll();
  const wifi = all.find((l) => l.name === "Internet Wifi VNPT");
  assert.ok(wifi);
  assert.equal(wifi!.items.length, 2);
  const xtra2 = wifi!.items.find((i) => i.value === "Fiber Xtra 2");
  assert.equal(xtra2?.price, 500000);
  assert.equal(xtra2?.vatPercent, 10);
  assert.equal(xtra2?.categoryNote, "Doanh nghiệp");

  const bhxh = all.find((l) => l.name === "VNPT BHXH");
  assert.equal(bhxh?.items.length, 1);
});

test("importExcel: import lại Gói trùng tên thì CẬP NHẬT giá, không tạo trùng; bỏ qua dòng thiếu dữ liệu", async () => {
  await resetTestData();
  const list = await service.createList("Internet Wifi VNPT");
  await service.addItem(list.id, "Fiber Xtra 2", 400000);

  const buffer = buildExcel([
    { "Loại hình": "Internet Wifi VNPT", Gói: "Fiber Xtra 2", "Đơn giá": 500000, "Thuế VAT": 10 },
    { "Loại hình": "", Gói: "Thiếu loại hình", "Đơn giá": 1000 },
  ]);

  const result = await service.importExcel(buffer);
  assert.equal(result.listsCreated, 0);
  assert.equal(result.itemsCreated, 0);
  assert.equal(result.itemsUpdated, 1);
  assert.equal(result.errors.length, 1);

  const after = await service.getList(list.id);
  assert.equal(after?.items.length, 1);
  assert.equal(after?.items[0].price, 500000);
  assert.equal(after?.items[0].vatPercent, 10);
});

test("listAll trả về danh mục kèm theo các giá trị của nó", async () => {
  await resetTestData();
  const a = await service.createList("Kênh bán");
  const b = await service.createList("Lĩnh vực kinh doanh");
  await service.addItem(a.id, "Online");
  await service.addItem(b.id, "Giáo dục");

  const all = await service.listAll();
  assert.equal(all.length, 2);
  const kenhBan = all.find((l) => l.id === a.id);
  assert.equal(kenhBan?.items.length, 1);
  assert.equal(kenhBan?.items[0].value, "Online");
});
