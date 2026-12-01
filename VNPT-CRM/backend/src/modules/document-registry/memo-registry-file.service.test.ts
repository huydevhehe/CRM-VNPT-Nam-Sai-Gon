import { test } from "node:test";
import assert from "node:assert/strict";

const { initDatabase } = await import("../../database/db.js");
const { MemoRegistryService } = await import("./memo-registry.service.js");
const { MemoRegistryFileService } = await import("./memo-registry-file.service.js");

await initDatabase();

function fakeJpegBuffer(): Buffer {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("fake jpeg content")]);
}

async function createTestMemo(suffix: string): Promise<string> {
  const memoService = new MemoRegistryService();
  const memo = await memoService.register({
    docNumber: `MF${suffix}`,
    registeredBy: "Admin Test",
  });
  return memo.id;
}

test("save rejects a file whose content does not match its extension", async () => {
  const service = new MemoRegistryFileService();
  const memoId = await createTestMemo(`${String(Date.now()).slice(-8)}B`);
  await assert.rejects(
    () =>
      service.save(
        memoId,
        { originalname: "scan.jpg", buffer: Buffer.from("not a real jpeg"), mimetype: "image/jpeg", size: 16 },
        "Admin"
      ),
    /không khớp định dạng/i
  );
});

test("save stores a valid JPEG and getLatestForMemo returns it", async () => {
  const service = new MemoRegistryFileService();
  const memoId = await createTestMemo(`${String(Date.now()).slice(-8)}O`);

  const saved = await service.save(
    memoId,
    { originalname: "to-trinh-scan.jpg", buffer: fakeJpegBuffer(), mimetype: "image/jpeg", size: 100 },
    "Nguyễn Văn A"
  );
  assert.equal(saved.originalName, "to-trinh-scan.jpg");
  assert.equal(saved.uploadedBy, "Nguyễn Văn A");

  const latest = await service.getLatestForMemo(memoId);
  assert.ok(latest);
  assert.equal(latest!.id, saved.id);

  const file = await service.getFile(saved.id);
  assert.equal(file.originalName, "to-trinh-scan.jpg");
});

test("getLatestForMemos returns the most recent file per memo id", async () => {
  const service = new MemoRegistryFileService();
  const suffix = String(Date.now()).slice(-7);
  const memoA = await createTestMemo(`${suffix}A`);
  const memoB = await createTestMemo(`${suffix}B`);

  const first = await service.save(
    memoA,
    { originalname: "a1.jpg", buffer: fakeJpegBuffer(), mimetype: "image/jpeg", size: 100 },
    "Admin"
  );
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = await service.save(
    memoA,
    { originalname: "a2.jpg", buffer: fakeJpegBuffer(), mimetype: "image/jpeg", size: 100 },
    "Admin"
  );

  const map = await service.getLatestForMemos([memoA, memoB, "MEMO-DOES-NOT-EXIST"]);
  assert.equal(map.get(memoA)?.id, second.id);
  assert.notEqual(map.get(memoA)?.id, first.id);
  assert.equal(map.has(memoB), false);
  assert.equal(map.has("MEMO-DOES-NOT-EXIST"), false);
});
