import { test } from "node:test";
import assert from "node:assert/strict";

const { initDatabase, run, query } = await import("../../database/db.js");
const { RenewalService } = await import("./renewal.service.js");
const { parseExcelDate } = await import("../../utils/excel-date.js");
const { todayVn } = await import("../../utils/date-vn.js");

await initDatabase();

test("parseExcelDate handles serial numbers, dd/mm/yyyy, yyyy-mm-dd and garbage", () => {
  assert.equal(parseExcelDate(45962), "2025-11-01");
  assert.equal(parseExcelDate("05/11/2026"), "2026-11-05");
  assert.equal(parseExcelDate("2026-11-05"), "2026-11-05");
  assert.equal(parseExcelDate("rác"), null);
  assert.equal(parseExcelDate(""), null);
  assert.equal(parseExcelDate(undefined), null);
  assert.equal(parseExcelDate(null), null);
  assert.equal(parseExcelDate("32/13/2026"), null);
});

async function createTestRenewal(suffix: string | number, overrides: Partial<{
  status: string;
  expiryDate: string | null;
  renewedAt: string | null;
}> = {}): Promise<string> {
  const id = `RN-TEST-${suffix}`;
  await run(
    `INSERT INTO renewals (
      id, transaction_code, subscriber_code, customer_name, payment_code,
      installation_address, staff_name, term_amount, duration_months,
      cohort, status, expiry_date, renewed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      `GD-TEST-${suffix}`,
      `SUB-TEST-${suffix}`,
      `KH Renewal Test ${suffix}`,
      `PC-TEST-${suffix}`,
      "Địa chỉ test",
      "AM Renewal Test",
      100000,
      12,
      "THÁNG T",
      overrides.status ?? "Chưa xử lý",
      overrides.expiryDate ?? null,
      overrides.renewedAt ?? null,
    ]
  );
  return id;
}

test("updateStatus to Hoàn thành sets renewed_at to today when it was NULL", async () => {
  const service = new RenewalService();
  const suffix = Date.now();
  const id = await createTestRenewal(suffix, { status: "Chưa xử lý", renewedAt: null });

  await service.updateStatus(id, "Hoàn thành", undefined, "Admin");

  const rows = await query<{ renewed_at: string | null }>("SELECT renewed_at FROM renewals WHERE id = ?", [id]);
  assert.equal(rows[0].renewed_at, todayVn());
});

test("updateStatus away from Hoàn thành clears renewed_at", async () => {
  const service = new RenewalService();
  const suffix = `${Date.now()}-clear`;
  const id = await createTestRenewal(suffix, { status: "Hoàn thành", renewedAt: "2026-10-05" });

  await service.updateStatus(id, "Chưa xử lý", undefined, "Admin");

  const rows = await query<{ renewed_at: string | null }>("SELECT renewed_at FROM renewals WHERE id = ?", [id]);
  assert.equal(rows[0].renewed_at, null);
});

test("updateStatus keeps renewed_at untouched when staying outside Hoàn thành", async () => {
  const service = new RenewalService();
  const suffix = `${Date.now()}-noop`;
  const id = await createTestRenewal(suffix, { status: "Chưa xử lý", renewedAt: null });

  await service.updateStatus(id, "Khách hẹn thanh toán", undefined, "Admin");

  const rows = await query<{ renewed_at: string | null }>("SELECT renewed_at FROM renewals WHERE id = ?", [id]);
  assert.equal(rows[0].renewed_at, null);
});

test("importExcel reads expiry date column with accented/unaccented aliases", async () => {
  const XLSX = await import("xlsx");
  const service = new RenewalService();
  const suffix = Date.now();

  const rows = [
    {
      "TÊN NHÂN VIÊN CHĂM": "AM Import Expiry Test",
      "MA_THANH TOÁN": `PC-EXP-${suffix}`,
      "MA_THUÊ BAO": `SUB-EXP-${suffix}`,
      "TEN_THUÊ BAO": `KH Expiry ${suffix}`,
      "MÃ GIAO DỊCH": `GD-EXP-${suffix}`,
      "THÁNG T": 100000,
      "NGAY HET HAN": "05/11/2026",
    },
  ];
  const sheet = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "GIA HẠN");
  const buffer = XLSX.write(wb, { type: "buffer" }) as Buffer;

  await service.importExcel(buffer, "THÁNG T", "Admin");

  const created = await query<{ expiry_date: string | null }>(
    "SELECT expiry_date FROM renewals WHERE transaction_code = ?",
    [`GD-EXP-${suffix}`]
  );
  assert.equal(created.length, 1);
  assert.equal(created[0].expiry_date, "2026-11-05");
});

test("importExcel reads real VNPT export columns (TEN_NV, TEN_TB) — not just the legacy aliases", async () => {
  const XLSX = await import("xlsx");
  const service = new RenewalService();
  const suffix = Date.now();

  // Tên cột lấy đúng từ file xuất thật của VNPT (cùng quy ước với "TẬP NỢ
  // KH1.xlsx" của module nợ), khác với alias cũ (TÊN NHÂN VIÊN CHĂM / TEN_THUÊ BAO).
  const rows = [
    {
      TEN_NV: "AM Real Export Test",
      MA_TT: `PC-REAL-${suffix}`,
      MA_TB: `SUB-REAL-${suffix}`,
      TEN_TB: `KH Real Export ${suffix}`,
      DIACHI_LD: "123 Test Street",
      "MÃ GIAO DỊCH": `GD-REAL-${suffix}`,
      "THÁNG T": 100000,
    },
  ];
  const sheet = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "GIA HẠN");
  const buffer = XLSX.write(wb, { type: "buffer" }) as Buffer;

  const result = await service.importExcel(buffer, "THÁNG T", "Admin");
  assert.equal(result.importedCount, 1, `Phải nhập được 1 dòng, lỗi: ${JSON.stringify(result.errors)}`);
  assert.equal(result.skippedCount, 0);

  const created = await query<{ customer_name: string; staff_name: string }>(
    "SELECT customer_name, staff_name FROM renewals WHERE transaction_code = ?",
    [`GD-REAL-${suffix}`]
  );
  assert.equal(created.length, 1);
  assert.equal(created[0].customer_name, `KH Real Export ${suffix}`);
  assert.equal(created[0].staff_name, "AM Real Export Test");
});

test("Admin updateDates sets expiry and renewed dates manually", async () => {
  const service = new RenewalService();
  const suffix = `${Date.now()}-dates`;
  const id = await createTestRenewal(suffix);

  const updated = await service.updateDates(id, { expiryDate: "2026-12-31", renewedAt: "2027-01-03" });
  assert.equal(updated.expiry_date, "2026-12-31");
  assert.equal(updated.renewed_at, "2027-01-03");

  const cleared = await service.updateDates(id, { expiryDate: null, renewedAt: null });
  assert.equal(cleared.expiry_date, null);
  assert.equal(cleared.renewed_at, null);

  await assert.rejects(() => service.updateDates(id, { expiryDate: "31/12/2026" }), /ngày/i);
});

test("rolloverPeriod: Tháng T cũ -> Tháng T+1 (quá hạn); Tháng T-1 (chuẩn bị trước) -> Tháng T mới", async () => {
  const service = new RenewalService();
  const suffix = `${Date.now()}-rollover`;

  const oldTDone = await createTestRenewal(`${suffix}-t-done`, { status: "Hoàn thành" });
  const oldTPending = await createTestRenewal(`${suffix}-t-pending`);
  const stagedId = `RN-TEST-${suffix}-staged`;
  await run(
    `INSERT INTO renewals (
      id, transaction_code, subscriber_code, customer_name, payment_code,
      installation_address, staff_name, term_amount, duration_months,
      cohort, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      stagedId,
      `GD-TEST-${suffix}-staged`,
      `SUB-TEST-${suffix}-staged`,
      `KH Renewal Test ${suffix}-staged`,
      `PC-TEST-${suffix}-staged`,
      "Địa chỉ test",
      "AM Renewal Test",
      100000,
      12,
      "THÁNG T-1",
      "Chưa xử lý",
    ]
  );

  const result = await service.rolloverPeriod("Admin");
  assert.ok(result.movedToOverdue >= 2);
  assert.ok(result.promotedToCurrent >= 1);

  const rows = await query<{ id: string; cohort: string }>(
    "SELECT id, cohort FROM renewals WHERE id IN (?, ?, ?)",
    [oldTDone, oldTPending, stagedId]
  );
  const byId = Object.fromEntries(rows.map((r) => [r.id, r.cohort]));
  assert.equal(byId[oldTDone], "THÁNG T+1");
  assert.equal(byId[oldTPending], "THÁNG T+1");
  assert.equal(byId[stagedId], "THÁNG T");
});
