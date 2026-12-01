import { test } from "node:test";
import assert from "node:assert/strict";

const { initDatabase, run } = await import("../../database/db.js");
const { ContractPaymentFileService } = await import("./contract-payment-file.service.js");

await initDatabase();

async function createTestPayment(suffix: string): Promise<string> {
  const contractId = `CTR-TEST-PAYFILE-${suffix}`;
  await run(
    `INSERT INTO contracts (
      id, transaction_code, customer_name, subscriber_codes, total_value, channel,
      deployment_status, payment_status, document_status, has_revenue
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [contractId, `GD-PAYFILE-${suffix}`, `KH PayFile Test ${suffix}`, "[]", 1000000, "Trực tiếp", "Chưa triển khai", "Tạm ứng", "Soạn thảo", 1]
  );
  const paymentId = `PAY-TEST-${suffix}`;
  await run(
    `INSERT INTO contract_payments (id, contract_id, amount, paid_date, document_ref, staff_name, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [paymentId, contractId, 500000, "2026-11-30", "UNC-TEST", "Admin", new Date().toISOString()]
  );
  return paymentId;
}

function fakeJpegBuffer(): Buffer {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("fake jpeg content")]);
}

test("save rejects a file whose content does not match its extension", async () => {
  const service = new ContractPaymentFileService();
  const paymentId = await createTestPayment(`${Date.now()}-badext`);
  await assert.rejects(
    () =>
      service.save(
        paymentId,
        {
          originalname: "unc.jpg",
          buffer: Buffer.from("not a real jpeg"),
          mimetype: "image/jpeg",
          size: 16,
        },
        "Admin"
      ),
    /không khớp định dạng/i
  );
});

test("save stores a valid JPEG and getLatestForPayment returns it", async () => {
  const service = new ContractPaymentFileService();
  const paymentId = await createTestPayment(`${Date.now()}-ok`);

  const saved = await service.save(
    paymentId,
    {
      originalname: "unc-tam-ung.jpg",
      buffer: fakeJpegBuffer(),
      mimetype: "image/jpeg",
      size: 100,
    },
    "Nguyễn Văn A"
  );
  assert.equal(saved.originalName, "unc-tam-ung.jpg");
  assert.equal(saved.uploadedBy, "Nguyễn Văn A");

  const latest = await service.getLatestForPayment(paymentId);
  assert.ok(latest);
  assert.equal(latest!.id, saved.id);

  const file = await service.getFile(saved.id);
  assert.equal(file.originalName, "unc-tam-ung.jpg");
});

test("getLatestForPayments returns the most recent file per payment id", async () => {
  const service = new ContractPaymentFileService();
  const suffix = `${Date.now()}-bulk`;
  const paymentA = await createTestPayment(`${suffix}-a`);
  const paymentB = await createTestPayment(`${suffix}-b`);

  const first = await service.save(
    paymentA,
    { originalname: "a1.jpg", buffer: fakeJpegBuffer(), mimetype: "image/jpeg", size: 100 },
    "Admin"
  );
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = await service.save(
    paymentA,
    { originalname: "a2.jpg", buffer: fakeJpegBuffer(), mimetype: "image/jpeg", size: 100 },
    "Admin"
  );

  const map = await service.getLatestForPayments([paymentA, paymentB, "PAY-DOES-NOT-EXIST"]);
  assert.equal(map.get(paymentA)?.id, second.id);
  assert.notEqual(map.get(paymentA)?.id, first.id);
  assert.equal(map.has(paymentB), false);
  assert.equal(map.has("PAY-DOES-NOT-EXIST"), false);
});
