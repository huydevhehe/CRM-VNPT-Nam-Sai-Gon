import { test } from "node:test";
import assert from "node:assert/strict";

const { initDatabase, query, run } = await import("../../database/db.js");
const { CommissionService } = await import("./commission.service.js");
const { ContractService } = await import("../contract/contract.service.js");
const { todayVn } = await import("../../utils/date-vn.js");

await initDatabase();

const contractService = new ContractService();

/** Tạo một CTV (role CTV) trực tiếp trong DB, trả về id. */
async function createTestCtv(suffix: string | number): Promise<{ id: string; name: string }> {
  const id = `USR-CTV-TEST-${suffix}`;
  const name = `CTV Test ${suffix}`;
  await run(
    "INSERT INTO users (id, username, password_hash, name, role, email, status, referral_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [id, `ctv-test-${suffix}`, "x", name, "CTV", null, "Đang hoạt động", `REF-${suffix}`]
  );
  return { id, name };
}

/** Tạo một đơn hàng (contracts) trực tiếp trong DB, trả về id. */
async function createTestContract(input: {
  id: string;
  transactionCode: string;
  customerName: string;
  totalValue: number;
  referredByCtvId?: string | null;
  amStaff?: string | null;
}): Promise<void> {
  await run(
    `INSERT INTO contracts (
      id, transaction_code, customer_name, subscriber_codes, total_value, channel,
      referred_by_ctv_id, am_staff, collected_amount
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.id,
      input.transactionCode,
      input.customerName,
      JSON.stringify(["TB-TEST"]),
      input.totalValue,
      "Trực tiếp",
      input.referredByCtvId ?? null,
      input.amStaff ?? null,
      0,
    ]
  );
}

test("createForContract rethrows a non-unique constraint violation instead of swallowing it", async () => {
  const suffix = Date.now();
  const ctvId = `USR-CTV-TEST-NULLNAME-${suffix}`;
  // Tạo CTV với name NULL để lần INSERT commissions vi phạm NOT NULL trên
  // recipient_name — một lỗi constraint KHÁC với unique index
  // (contract_id, ctv_id), phải được ném lại, không được coi là "đã tồn tại".
  await run(
    "INSERT INTO users (id, username, password_hash, name, role, email, status) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [ctvId, `ctv-test-nullname-${suffix}`, "x", null, "CTV", null, "Đang hoạt động"]
  );

  const service = new CommissionService();
  await assert.rejects(() =>
    service.createForContract({
      id: `CTR-TEST-NULLNAME-${suffix}`,
      transaction_code: `GD-TEST-NULLNAME-${suffix}`,
      total_value: 1000000,
      referred_by_ctv_id: ctvId,
    })
  );
});

test("createForContract: đơn không có CTV nhưng có AM bán hàng -> sinh hoa hồng nội bộ 5% giá trị đơn, gắn đúng contract_id", async () => {
  const suffix = Date.now();
  const contractId = `CTR-INTERNAL-${suffix}`;
  await createTestContract({
    id: contractId,
    transactionCode: `GD-INTERNAL-${suffix}`,
    customerName: `Khách Nội Bộ ${suffix}`,
    totalValue: 10000000,
    amStaff: "Nguyễn Thị Tình",
  });

  const service = new CommissionService();
  const created = await service.createForContract({
    id: contractId,
    transaction_code: `GD-INTERNAL-${suffix}`,
    total_value: 10000000,
    referred_by_ctv_id: null,
    am_staff: "Nguyễn Thị Tình",
  });

  assert.ok(created);
  assert.equal(created!.type, "Hoa hồng nội bộ");
  assert.equal(created!.amount, 500000); // 5% của 10.000.000
  assert.equal(created!.contractId, contractId);
  assert.equal(created!.ctvId, null);
  assert.equal(created!.customerName, `Khách Nội Bộ ${suffix}`);
  assert.equal(created!.referrerName, "Nguyễn Thị Tình");

  // Gọi lại lần 2 phải idempotent — không tạo thêm dòng mới.
  const createdAgain = await service.createForContract({
    id: contractId,
    transaction_code: `GD-INTERNAL-${suffix}`,
    total_value: 10000000,
    referred_by_ctv_id: null,
    am_staff: "Nguyễn Thị Tình",
  });
  assert.equal(createdAgain!.id, created!.id);

  const all = await query("SELECT id FROM commissions WHERE contract_id = ?", [contractId]);
  assert.equal(all.length, 1);
});

test("createForContract: đơn không CTV và không có AM bán hàng -> không tạo hoa hồng (trả về null)", async () => {
  const suffix = Date.now();
  const service = new CommissionService();
  const result = await service.createForContract({
    id: `CTR-NOAM-${suffix}`,
    transaction_code: `GD-NOAM-${suffix}`,
    total_value: 5000000,
    referred_by_ctv_id: null,
    am_staff: null,
  });
  assert.equal(result, null);

  const rows = await query("SELECT id FROM commissions WHERE transaction_code = ?", [
    `GD-NOAM-${suffix}`,
  ]);
  assert.equal(rows.length, 0);
});

test("recalculateForContract cập nhật lại số tiền hoa hồng nội bộ khi giá trị đơn đổi, chỉ khi còn Chờ nhận", async () => {
  const suffix = Date.now();
  const contractId = `CTR-RECALC-INT-${suffix}`;
  await createTestContract({
    id: contractId,
    transactionCode: `GD-RECALC-INT-${suffix}`,
    customerName: `Khách Recalc Nội Bộ ${suffix}`,
    totalValue: 10000000,
    amStaff: "Nguyễn Thị Tình",
  });

  const service = new CommissionService();
  const created = await service.createForContract({
    id: contractId,
    transaction_code: `GD-RECALC-INT-${suffix}`,
    total_value: 10000000,
    referred_by_ctv_id: null,
    am_staff: "Nguyễn Thị Tình",
  });
  assert.equal(created!.amount, 500000);

  await service.recalculateForContract(contractId, 20000000);
  const updated = await service.getAll();
  const row = updated.find((c) => c.id === created!.id);
  assert.equal(row!.amount, 1000000); // 5% của 20.000.000
});

test("updateAmount updates amount and note, preserving other fields", async () => {
  const service = new CommissionService();
  const id = `HH-TEST-AMOUNT-${Date.now()}`;
  await run(
    `INSERT INTO commissions (id, recipient_name, type, transaction_code, amount, status, date)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, "CTV Test", "Hoa hồng CTV", "GD-TEST-1", 100000, "Chờ chi", "2026-11-08"]
  );

  const updated = await (service as any).updateAmount(id, 250000, "Áp dụng mức 25% gói Fiber");
  assert.equal(updated.amount, 250000);
  assert.equal(updated.note, "Áp dụng mức 25% gói Fiber");
  assert.equal(updated.recipientName, "CTV Test");
  assert.equal(updated.status, "Chờ chi");
});

test("updateAmount throws when amount < 0", async () => {
  const service = new CommissionService();
  await assert.rejects(
    () => (service as any).updateAmount("HH-NONEXISTENT", -50000, null),
    /hợp lệ/
  );
});

test("updateAmount throws not found when id does not exist", async () => {
  const service = new CommissionService();
  await assert.rejects(
    () => (service as any).updateAmount("HH-NONEXISTENT-XYZ", 150000, null),
    /Không tìm thấy Hoa hồng/
  );
});

test("getAll exposes referrer and customer paid from linked order", async () => {
  const suffix = Date.now();
  const ctv = await createTestCtv(`LINKED-${suffix}`);
  const contractId = `CTR-LINKED-${suffix}`;
  await createTestContract({
    id: contractId,
    transactionCode: `GD-LINKED-${suffix}`,
    customerName: `Khách Linked ${suffix}`,
    totalValue: 5000000,
    referredByCtvId: ctv.id,
  });

  await contractService.addPayment(contractId, { amount: 3000000 }, "Admin Test");

  const service = new CommissionService();
  const created = await service.createForContract({
    id: contractId,
    transaction_code: `GD-LINKED-${suffix}`,
    total_value: 5000000,
    referred_by_ctv_id: ctv.id,
  });
  assert.ok(created);

  const all = await service.getAll();
  const row = all.find((c) => c.id === created!.id);
  assert.ok(row, "Không tìm thấy dòng hoa hồng vừa tạo");
  assert.equal(row!.referrerName, ctv.name);
  assert.equal(row!.referrerCode, `REF-LINKED-${suffix}`);
  assert.equal(row!.customerName, `Khách Linked ${suffix}`);
  assert.equal(row!.customerPaid, 3000000);
  assert.equal(row!.customerPaidAuto, 3000000);
  assert.equal(row!.customerPaidOverride, null);
});

test("getAll falls back to transaction_code when contract_id is null", async () => {
  const suffix = Date.now();
  const contractId = `CTR-FALLBACK-${suffix}`;
  const txCode = `GD-FALLBACK-${suffix}`;
  await createTestContract({
    id: contractId,
    transactionCode: txCode,
    customerName: `Khách Fallback ${suffix}`,
    totalValue: 2000000,
    amStaff: null,
  });
  await contractService.addPayment(contractId, { amount: 2000000 }, "Admin Test");

  const comId = `HH-FALLBACK-${suffix}`;
  await run(
    `INSERT INTO commissions (id, recipient_name, type, transaction_code, amount, status, date)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [comId, "Nguyễn Thị Tình", "Hoa hồng nội bộ", txCode, 400000, "Chờ chi", "2026-11-10"]
  );
  await run("UPDATE contracts SET am_staff = ? WHERE id = ?", ["Nguyễn Thị Tình", contractId]);

  const service = new CommissionService();
  const all = await service.getAll();
  const row = all.find((c) => c.id === comId);
  assert.ok(row, "Không tìm thấy dòng hoa hồng (fallback theo transaction_code)");
  assert.equal(row!.customerName, `Khách Fallback ${suffix}`);
  assert.equal(row!.customerPaid, 2000000);
  assert.equal(row!.referrerName, "Nguyễn Thị Tình");
});

test("getAll returns null customerPaid when no order matches", async () => {
  const suffix = Date.now();
  const comId = `HH-NOORDER-${suffix}`;
  await run(
    `INSERT INTO commissions (id, recipient_name, type, transaction_code, amount, status, date)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [comId, "Đại lý Không Rõ", "Hoa hồng chi kênh", `GD-NOORDER-${suffix}`, 100000, "Chờ chi", "2026-11-10"]
  );

  const service = new CommissionService();
  const all = await service.getAll();
  const row = all.find((c) => c.id === comId);
  assert.ok(row, "Không tìm thấy dòng hoa hồng không gắn đơn hàng");
  assert.equal(row!.customerName, null);
  assert.equal(row!.customerPaidAuto, null);
  assert.equal(row!.customerPaid, null);
  // Hoa hồng chi kênh không có CTV -> người giới thiệu lấy recipient_name.
  assert.equal(row!.referrerName, "Đại lý Không Rõ");
});

test("customerPaid follows new payments until overridden", async () => {
  const suffix = Date.now();
  const ctv = await createTestCtv(`OVERRIDE-${suffix}`);
  const contractId = `CTR-OVERRIDE-${suffix}`;
  await createTestContract({
    id: contractId,
    transactionCode: `GD-OVERRIDE-${suffix}`,
    customerName: `Khách Override ${suffix}`,
    totalValue: 5000000,
    referredByCtvId: ctv.id,
  });

  const service = new CommissionService();
  const created = await service.createForContract({
    id: contractId,
    transaction_code: `GD-OVERRIDE-${suffix}`,
    total_value: 5000000,
    referred_by_ctv_id: ctv.id,
  });
  assert.ok(created);

  await contractService.addPayment(contractId, { amount: 1000000 }, "Admin Test");
  let all = await service.getAll();
  let row = all.find((c) => c.id === created!.id);
  assert.equal(row!.customerPaid, 1000000);

  // Admin ghi đè "khách đã chi" = 1 000 000.
  await run("UPDATE commissions SET customer_paid_override = ? WHERE id = ?", [1000000, created!.id]);

  await contractService.addPayment(contractId, { amount: 2000000 }, "Admin Test");
  all = await service.getAll();
  row = all.find((c) => c.id === created!.id);
  assert.equal(row!.customerPaidAuto, 3000000);
  assert.equal(row!.customerPaid, 1000000);
});

test("updatePayout sets paid out amount and default date", async () => {
  const service = new CommissionService();
  const id = `HH-TEST-PAYOUT-${Date.now()}`;
  await run(
    `INSERT INTO commissions (id, recipient_name, type, transaction_code, amount, status, date)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, "CTV Payout", "Hoa hồng CTV", "GD-PAYOUT-1", 1000000, "Chờ chi", "2026-11-08"]
  );

  const updated = await service.updatePayout(id, { paidOutAmount: 500000 });
  assert.equal(updated.paidOutAmount, 500000);
  assert.equal(updated.paidOutDate, todayVn());
  assert.equal(updated.remaining, 500000);
});

test("updatePayout null override restores auto value", async () => {
  const suffix = Date.now();
  const ctv = await createTestCtv(`PAYOUT-${suffix}`);
  const contractId = `CTR-PAYOUT-${suffix}`;
  await createTestContract({
    id: contractId,
    transactionCode: `GD-PAYOUT-${suffix}`,
    customerName: `Khách Payout ${suffix}`,
    totalValue: 5000000,
    referredByCtvId: ctv.id,
  });
  await contractService.addPayment(contractId, { amount: 4000000 }, "Admin Test");

  const service = new CommissionService();
  const created = await service.createForContract({
    id: contractId,
    transaction_code: `GD-PAYOUT-${suffix}`,
    total_value: 5000000,
    referred_by_ctv_id: ctv.id,
  });
  assert.ok(created);

  const overridden = await service.updatePayout(created!.id, { customerPaidOverride: 1000000 });
  assert.equal(overridden.customerPaid, 1000000);

  const restored = await service.updatePayout(created!.id, { customerPaidOverride: null });
  assert.equal(restored.customerPaidOverride, null);
  assert.equal(restored.customerPaid, 4000000);
});

test("updatePayout rejects negative amounts", async () => {
  const service = new CommissionService();
  const id = `HH-TEST-NEG-${Date.now()}`;
  await run(
    `INSERT INTO commissions (id, recipient_name, type, transaction_code, amount, status, date)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, "CTV Neg", "Hoa hồng CTV", "GD-NEG-1", 1000000, "Chờ chi", "2026-11-08"]
  );

  await assert.rejects(() => service.updatePayout(id, { paidOutAmount: -100 }), /hợp lệ/);
  await assert.rejects(() => service.updatePayout(id, { customerPaidOverride: -100 }), /hợp lệ/);
});

test("updatePayout remaining can be negative when overpaid", async () => {
  const service = new CommissionService();
  const id = `HH-TEST-OVERPAID-${Date.now()}`;
  await run(
    `INSERT INTO commissions (id, recipient_name, type, transaction_code, amount, status, date)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, "CTV Overpaid", "Hoa hồng CTV", "GD-OVERPAID-1", 1000000, "Chờ chi", "2026-11-08"]
  );

  const updated = await service.updatePayout(id, { paidOutAmount: 1500000 });
  assert.equal(updated.remaining, -500000);
});

test("updatePayout throws not found when id does not exist", async () => {
  const service = new CommissionService();
  await assert.rejects(
    () => service.updatePayout("HH-NONEXISTENT-PAYOUT", { paidOutAmount: 1000 }),
    /Không tìm thấy Hoa hồng/
  );
});

test("summary counts distinct customers and sums paid", async () => {
  const suffix = Date.now();
  const ctv = await createTestCtv(`SUMMARY-${suffix}`);
  const customerX = `Khách X ${suffix}`;
  const customerY = `Khách Y ${suffix}`;

  const contracts = [
    { id: `CTR-SUM-1-${suffix}`, customerName: customerX, totalValue: 4000000, paid: 2000000 },
    { id: `CTR-SUM-2-${suffix}`, customerName: customerX, totalValue: 5000000, paid: 3000000 },
    { id: `CTR-SUM-3-${suffix}`, customerName: customerY, totalValue: 6000000, paid: 1000000 },
  ];

  const service = new CommissionService();
  let totalCommission = 0;
  let totalCustomerPaid = 0;

  for (const c of contracts) {
    await createTestContract({
      id: c.id,
      transactionCode: `${c.id}-TX`,
      customerName: c.customerName,
      totalValue: c.totalValue,
      referredByCtvId: ctv.id,
    });
    await contractService.addPayment(c.id, { amount: c.paid }, "Admin Test");
    const created = await service.createForContract({
      id: c.id,
      transaction_code: `${c.id}-TX`,
      total_value: c.totalValue,
      referred_by_ctv_id: ctv.id,
    });
    assert.ok(created);
    totalCommission += created!.amount;
    totalCustomerPaid += c.paid;
  }

  const summary = await service.getReferrerSummary();
  const group = summary.find((g) => g.referrerName === ctv.name);
  assert.ok(group, "Không tìm thấy nhóm thống kê của CTV vừa tạo");
  assert.equal(group!.customerCount, 2);
  assert.equal(group!.orderCount, 3);
  assert.equal(group!.totalCustomerPaid, totalCustomerPaid);
  assert.equal(group!.totalCommission, totalCommission);
});

test("remove deletes a commission row and throws not found afterwards", async () => {
  const service = new CommissionService();
  const suffix = `${Date.now()}-remove`;
  const ctv = await createTestCtv(suffix);
  await createTestContract({
    id: `CT-REMOVE-${suffix}`,
    transactionCode: `TX-REMOVE-${suffix}`,
    customerName: `KH remove ${suffix}`,
    totalValue: 1_000_000,
    referredByCtvId: ctv.id,
  });

  const created = await service.createForContract({
    id: `CT-REMOVE-${suffix}`,
    transaction_code: `TX-REMOVE-${suffix}`,
    total_value: 1_000_000,
    referred_by_ctv_id: ctv.id,
  });
  assert.ok(created);

  await service.remove(created!.id);

  const rows = await query<{ id: string }>("SELECT id FROM commissions WHERE id = ?", [created!.id]);
  assert.equal(rows.length, 0);

  await assert.rejects(() => service.remove(created!.id), /Không tìm thấy Hoa hồng/);
});

test("getAll exposes amStaff, channel and channelSourceName from the linked order", async () => {
  const service = new CommissionService();
  const suffix = `${Date.now()}-channel`;
  const ctv = await createTestCtv(suffix);
  const contractId = `CT-CHANNEL-${suffix}`;

  await run(
    `INSERT INTO contracts (
      id, transaction_code, customer_name, subscriber_codes, total_value, channel,
      referred_by_ctv_id, am_staff, collected_amount
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      contractId,
      `TX-CHANNEL-${suffix}`,
      `KH channel ${suffix}`,
      JSON.stringify(["TB-TEST"]),
      1_000_000,
      "CTV giới thiệu",
      ctv.id,
      "AM Channel Test",
      0,
    ]
  );

  const created = await service.createForContract({
    id: contractId,
    transaction_code: `TX-CHANNEL-${suffix}`,
    total_value: 1_000_000,
    referred_by_ctv_id: ctv.id,
    am_staff: "AM Channel Test",
  });
  assert.ok(created);

  const all = await service.getAll();
  const row = all.find((r) => r.id === created!.id);
  assert.ok(row);
  assert.equal(row!.amStaff, "AM Channel Test");
  assert.equal(row!.channel, "CTV giới thiệu");
  // Kênh CTV không có dòng trong channel_sources -> dùng tên CTV làm chi tiết kênh.
  assert.equal(row!.channelSourceName, ctv.name);
});
