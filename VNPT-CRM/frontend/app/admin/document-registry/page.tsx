"use client";

import { useState } from "react";
import QuotesPage from "../quotes/page";
import PaymentRequestsPage from "../payment-requests/page";
import DocumentRegistryPanel from "@/components/admin/documents/DocumentRegistryPanel";

type DocTab = "bao-gia" | "de-nghi-thanh-toan" | "to-trinh";

const TABS: { id: DocTab; label: string }[] = [
  { id: "bao-gia", label: "Báo giá" },
  { id: "de-nghi-thanh-toan", label: "Đề nghị thanh toán" },
  { id: "to-trinh", label: "Tờ trình & Sổ số" },
];

/**
 * Gộp Báo giá / Đề nghị thanh toán / Tờ trình vào 1 trang theo feedback đợt
 * này (trước đây là 3 mục sidebar riêng). Mỗi tab tái dùng nguyên component
 * trang cũ (không đổi logic bên trong) để giảm rủi ro — `/admin/quotes` và
 * `/admin/payment-requests` vẫn còn route riêng (không bị xóa) phòng khi có
 * link cũ trỏ tới.
 */
export default function DocumentRegistryHubPage() {
  const [tab, setTab] = useState<DocTab>("bao-gia");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-bold text-slate-900">Sổ văn bản</h1>
        <p className="mt-1 text-sm text-slate-500">
          Báo giá, Đề nghị thanh toán và Tờ trình gộp chung một chỗ — chọn tab bên dưới.
        </p>
      </div>

      <div className="flex gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-1.5 w-fit">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-6 py-3 text-base font-bold transition-colors ${
              tab === t.id
                ? "bg-vnpt text-white shadow-md"
                : "text-slate-600 hover:bg-white hover:text-vnpt"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "bao-gia" && <QuotesPage />}
      {tab === "de-nghi-thanh-toan" && <PaymentRequestsPage />}
      {tab === "to-trinh" && <DocumentRegistryPanel />}
    </div>
  );
}
