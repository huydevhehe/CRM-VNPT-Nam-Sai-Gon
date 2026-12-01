"use client";

import { useState } from "react";
import { Eye, EyeOff, Copy, Lock } from "lucide-react";
import { ServiceRecord } from "@/lib/crm/types/crm.types";
import { revealInvoiceCredential } from "@/lib/api/services.api";

function InfoRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <span className="text-[10px] font-semibold uppercase text-slate-400">{label}</span>
      <div className="truncate text-slate-700">{value || "—"}</div>
    </div>
  );
}

interface InvoicePortalInfoProps {
  services: ServiceRecord[];
  isAdmin: boolean;
}

/** Thông tin đăng nhập hệ thống hóa đơn — chỉ hiện với dịch vụ "Hóa đơn điện tử" của khách. */
export default function InvoicePortalInfo({ services, isAdmin }: InvoicePortalInfoProps) {
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({});
  const [revealError, setRevealError] = useState<Record<string, string>>({});
  const [revealingId, setRevealingId] = useState<string | null>(null);

  const invoiceServices = services.filter((s) => s.isInvoicePortalService);

  async function handleReveal(service: ServiceRecord) {
    setRevealError((prev) => ({ ...prev, [service.id]: "" }));
    setRevealingId(service.id);
    try {
      const data = await revealInvoiceCredential(service.id);
      setRevealedPasswords((prev) => ({ ...prev, [service.id]: data.password || "" }));
    } catch (err) {
      setRevealError((prev) => ({
        ...prev,
        [service.id]: err instanceof Error ? err.message : "Không thể xem mật khẩu",
      }));
    } finally {
      setRevealingId(null);
    }
  }

  function hideRevealed(serviceId: string) {
    setRevealedPasswords((prev) => {
      const next = { ...prev };
      delete next[serviceId];
      return next;
    });
  }

  async function copyToClipboard(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Trình duyệt chặn clipboard (vd không phải HTTPS) — bỏ qua, không chặn người dùng.
    }
  }

  if (invoiceServices.length === 0) {
    return <p className="text-sm text-slate-400">Khách chưa có dịch vụ Hóa đơn điện tử.</p>;
  }

  return (
    <div className="space-y-2">
      {invoiceServices.map((service) => {
        const revealed = revealedPasswords[service.id];
        return (
          <div
            key={`cred-${service.id}`}
            data-testid="invoice-credential-block"
            className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs"
          >
            <h4 className="flex items-center gap-1.5 font-bold text-slate-700">
              <Lock className="h-3.5 w-3.5" />
              {service.serviceName}
            </h4>
            <InfoRow label="Link" value={service.invoicePortalUrl} />
            <InfoRow label="Tài khoản" value={service.invoicePortalUsername} />
            <div>
              <span className="text-[10px] font-semibold uppercase text-slate-400">Mật khẩu</span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-slate-700">
                  {revealed ?? service.invoicePortalPasswordMasked ?? "—"}
                </span>
                {isAdmin && service.invoicePortalPasswordMasked && (
                  <>
                    {revealed ? (
                      <>
                        <button
                          type="button"
                          title="Ẩn mật khẩu"
                          onClick={() => hideRevealed(service.id)}
                          className="rounded p-0.5 text-slate-400 hover:text-vnpt"
                        >
                          <EyeOff className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Sao chép"
                          onClick={() => copyToClipboard(revealed)}
                          className="rounded p-0.5 text-slate-400 hover:text-vnpt"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        title="Hiện mật khẩu"
                        disabled={revealingId === service.id}
                        onClick={() => handleReveal(service)}
                        className="rounded p-0.5 text-slate-400 hover:text-vnpt disabled:opacity-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
              {revealError[service.id] && (
                <p className="mt-0.5 text-[11px] text-rose-500">{revealError[service.id]}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
