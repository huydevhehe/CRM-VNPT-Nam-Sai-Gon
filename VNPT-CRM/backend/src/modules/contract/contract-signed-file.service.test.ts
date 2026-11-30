import { test } from "node:test";
import assert from "node:assert/strict";

const { initDatabase, run } = await import("../../database/db.js");
const { ContractSignedFileService } = await import("./contract-signed-file.service.js");

await initDatabase();

async function createTestContract(suffix: string): Promise<string> {
  const id = `CTR-TEST-SIGNED-${suffix}`;
  await run(
    `INSERT INTO contracts (
      id, transaction_code, customer_name, subscriber_codes, total_value, channel,
      deployment_status, payment_status, document_status, has_revenue
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, `GD-SIGNED-${suffix}`, `KH Signed Test ${suffix}`, "[]", 1000000, "Trực tiếp", "Chưa triển khai", "Chưa thanh toán", "Soạn thảo", 1]
  );
  return id;
}

function fakePdfBuffer(): Buffer {
  return Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("fake pdf content")]);
}

test("save rejects a file whose content does not match its extension", async () => {
  const service = new ContractSignedFileService();
  const contractId = await createTestContract(`${Date.now()}-badext`);
  await assert.rejects(
    () =>
      service.save(
        contractId,
        {
          originalname: "hop-dong.pdf",
          buffer: Buffer.from("not a real pdf"),
          mimetype: "application/pdf",
          size: 14,
        },
        "Admin"
      ),
    /không khớp định dạng/i
  );
});

test("save stores a valid PDF and getLatestForContract returns it", async () => {
  const service = new ContractSignedFileService();
  const contractId = await createTestContract(`${Date.now()}-ok`);

  const saved = await service.save(
    contractId,
    {
      originalname: "hop-dong-da-ky.pdf",
      buffer: fakePdfBuffer(),
      mimetype: "application/pdf",
      size: 100,
    },
    "Nguyễn Văn A"
  );
  assert.equal(saved.originalName, "hop-dong-da-ky.pdf");
  assert.equal(saved.uploadedBy, "Nguyễn Văn A");

  const latest = await service.getLatestForContract(contractId);
  assert.ok(latest);
  assert.equal(latest!.id, saved.id);

  const file = await service.getFile(saved.id);
  assert.equal(file.originalName, "hop-dong-da-ky.pdf");

  await service.remove(saved.id);
  const afterRemove = await service.getLatestForContract(contractId);
  assert.equal(afterRemove, null);
});

test("getLatestForContracts returns the most recent file per contract id", async () => {
  const service = new ContractSignedFileService();
  const suffix = `${Date.now()}-bulk`;
  const contractA = await createTestContract(`${suffix}-a`);
  const contractB = await createTestContract(`${suffix}-b`);

  const first = await service.save(
    contractA,
    { originalname: "a1.pdf", buffer: fakePdfBuffer(), mimetype: "application/pdf", size: 100 },
    "Admin"
  );
  // Upload lại lần 2 cho contractA -> phải lấy bản MỚI NHẤT, không phải first.
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = await service.save(
    contractA,
    { originalname: "a2.pdf", buffer: fakePdfBuffer(), mimetype: "application/pdf", size: 100 },
    "Admin"
  );

  const map = await service.getLatestForContracts([contractA, contractB, "CTR-DOES-NOT-EXIST"]);
  assert.equal(map.get(contractA)?.id, second.id);
  assert.notEqual(map.get(contractA)?.id, first.id);
  assert.equal(map.has(contractB), false);
  assert.equal(map.has("CTR-DOES-NOT-EXIST"), false);
});
