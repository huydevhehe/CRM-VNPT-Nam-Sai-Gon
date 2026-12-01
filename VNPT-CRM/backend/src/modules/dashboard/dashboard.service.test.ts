import test from "node:test";
import assert from "node:assert/strict";
import { initDatabase, run } from "../../database/db.js";
import { applySchemaExtensions } from "../../database/schema-extensions.js";
import { DashboardService } from "./dashboard.service.js";

await initDatabase();
await applySchemaExtensions();

const service = new DashboardService();

async function resetTestData() {
  await run("DELETE FROM contracts WHERE id LIKE 'DASH-%'");
}

async function insertContract(
  id: string,
  serviceGroup: string | null,
  deploymentStatus: string,
  paymentStatus: string
) {
  await run(
    `INSERT INTO contracts (
      id, transaction_code, customer_name, subscriber_codes, total_value, channel,
      service_group, deployment_status, payment_status, document_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, "GD-" + id, "Khách " + id, "[]", 1000000, "Trực tiếp", serviceGroup, deploymentStatus, paymentStatus, "Soạn thảo"]
  );
}

test("getLiveStats: orderSummary counts contracts by service group, payment status, and deployment-complete", async () => {
  await resetTestData();
  await insertContract("DASH-1", "BRCĐ", "Hoàn tất", "Đã thanh toán");
  await insertContract("DASH-2", "BRCĐ", "Chưa triển khai", "Chưa thanh toán");
  await insertContract("DASH-3", "CNTT", "Hoàn tất", "Tạm ứng");
  await insertContract("DASH-4", null, "Đang triển khai", "Chưa thanh toán");

  const stats = await service.getLiveStats();
  const groupCounts = new Map(stats.orderSummary.byServiceGroup.map((g) => [g.group, g.count]));
  const paymentCounts = new Map(stats.orderSummary.byPaymentStatus.map((p) => [p.status, p.count]));

  assert.ok((groupCounts.get("BRCĐ") ?? 0) >= 2);
  assert.ok((groupCounts.get("CNTT") ?? 0) >= 1);
  assert.ok((groupCounts.get("Khác") ?? 0) >= 1);
  assert.ok((paymentCounts.get("Đã thanh toán") ?? 0) >= 1);
  assert.ok((paymentCounts.get("Tạm ứng") ?? 0) >= 1);
  assert.ok((paymentCounts.get("Chưa thanh toán") ?? 0) >= 2);
  assert.ok(stats.orderSummary.deploymentCompleteCount >= 2);
  assert.ok(stats.orderSummary.total >= 4);
});
