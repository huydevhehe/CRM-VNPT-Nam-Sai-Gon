"use client";

import { useEffect, useState, FormEvent } from "react";
import { Mail, MessageSquare, AlertTriangle, CheckCircle2, ShieldAlert, CreditCard, Send, FileText, FileSpreadsheet } from "lucide-react";
import { useAuth } from "@/lib/auth/auth-context";
import {
  getSystemSettings,
  updateSystemSettings,
  sendTestEmail,
  listTemplates,
  uploadTemplate,
  downloadTemplate,
  SystemSettings,
  SmtpMode,
  TemplateInfo,
  TemplateKey,
} from "@/lib/api/settings.api";
import {
  downloadContractTemplate,
  getContractTemplates,
  renameContractTemplate,
  uploadContractTemplate,
} from "@/lib/api/contracts.api";
import { ContractTemplateOption } from "@/lib/crm/types/crm.types";

const TEMPLATE_LABELS: Record<TemplateKey, string> = {
  "payment-request": "Đề nghị thanh toán",
  quote: "Báo giá",
};

function TemplateUploadSection() {
  const [templates, setTemplates] = useState<TemplateInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingKey, setUploadingKey] = useState<TemplateKey | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<TemplateKey | null>(null);
  const [message, setMessage] = useState<{ key: TemplateKey; text: string; isError: boolean } | null>(null);

  function reload() {
    listTemplates()
      .then(setTemplates)
      .catch(() => setTemplates([]))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

  async function handleDownload(key: TemplateKey) {
    setDownloadingKey(key);
    setMessage(null);
    try {
      const blob = await downloadTemplate(key);
      const fileName = templates.find((t) => t.key === key)?.fileName || `${key}.docx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setMessage({
        key,
        text: err instanceof Error ? err.message : "Tải file mẫu thất bại.",
        isError: true,
      });
    } finally {
      setDownloadingKey(null);
    }
  }

  async function handleUpload(key: TemplateKey, file: File) {
    if (!file.name.toLowerCase().endsWith(".docx")) {
      setMessage({ key, text: "Chỉ chấp nhận file .docx", isError: true });
      return;
    }
    setUploadingKey(key);
    setMessage(null);
    try {
      await uploadTemplate(key, file);
      setMessage({ key, text: "Đã cập nhật file mẫu.", isError: false });
      reload();
    } catch (err) {
      setMessage({
        key,
        text: err instanceof Error ? err.message : "Tải file mẫu thất bại.",
        isError: true,
      });
    } finally {
      setUploadingKey(null);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="mb-4 flex items-center gap-2">
        <FileText className="h-4.5 w-4.5 text-vnpt" />
        <h2 className="text-sm font-bold text-slate-900">Biểu mẫu văn bản (.docx)</h2>
      </div>

      {loading ? (
        <p className="text-xs text-slate-400">Đang tải...</p>
      ) : (
        <div className="space-y-3">
          {(Object.keys(TEMPLATE_LABELS) as TemplateKey[]).map((key) => {
            const info = templates.find((t) => t.key === key);
            return (
              <div
                key={key}
                className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-800">{TEMPLATE_LABELS[key]}</p>
                  <p className="text-xs text-slate-500">
                    {info?.exists
                      ? `Cập nhật lần cuối: ${info.updatedAt ? new Date(info.updatedAt).toLocaleString("vi-VN") : ""}`
                      : "Chưa có file mẫu"}
                  </p>
                  {message?.key === key && (
                    <p className={`mt-1 text-xs ${message.isError ? "text-rose-600" : "text-emerald-600"}`}>
                      {message.text}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={!info?.exists || downloadingKey !== null}
                    onClick={() => handleDownload(key)}
                    className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {downloadingKey === key ? "Đang tải..." : "Tải file mẫu hiện tại"}
                  </button>
                  <label className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-vnpt px-3.5 text-xs font-bold text-vnpt hover:bg-sky-50">
                  {uploadingKey === key ? "Đang tải lên..." : "Thay file mẫu"}
                  <input
                    type="file"
                    accept=".docx"
                    className="hidden"
                    disabled={uploadingKey !== null}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUpload(key, file);
                      e.target.value = "";
                    }}
                  />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-400">
        Nên bấm <strong>Tải file mẫu hiện tại</strong> trước, chỉnh sửa trực tiếp trên file đó rồi upload lại — không
        soạn file hoàn toàn mới. Chỉ thay nguyên file mẫu Word — không sửa nội dung/placeholder trong trình duyệt. File
        mới phải giữ đúng các biến dạng <code>{"{Ten}"}</code> hoặc <code>{"${ten}"}</code> như file cũ thì hệ thống
        mới điền được dữ liệu.
      </p>
    </div>
  );
}

function ContractTemplateSection() {
  const [templates, setTemplates] = useState<ContractTemplateOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [labelDrafts, setLabelDrafts] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [message, setMessage] = useState<{ key: string; text: string; isError: boolean } | null>(null);

  function reload() {
    getContractTemplates()
      .then((data) => {
        setTemplates(data);
        setLabelDrafts(Object.fromEntries(data.map((t) => [t.key, t.label])));
      })
      .catch(() => setTemplates([]))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

  async function handleRename(key: string) {
    const label = (labelDrafts[key] || "").trim();
    if (!label) {
      setMessage({ key, text: "Tên mẫu không được để trống", isError: true });
      return;
    }
    setBusyKey(key);
    setMessage(null);
    try {
      await renameContractTemplate(key, label);
      setMessage({ key, text: "Đã đổi tên mẫu.", isError: false });
      reload();
    } catch (err) {
      setMessage({ key, text: err instanceof Error ? err.message : "Đổi tên thất bại.", isError: true });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDownload(key: string, fileName: string) {
    setDownloadingKey(key);
    setMessage(null);
    try {
      const blob = await downloadContractTemplate(key);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setMessage({ key, text: err instanceof Error ? err.message : "Tải file mẫu thất bại.", isError: true });
    } finally {
      setDownloadingKey(null);
    }
  }

  async function handleUpload(key: string, file: File) {
    if (!file.name.toLowerCase().endsWith(".docx")) {
      setMessage({ key, text: "Chỉ chấp nhận file .docx", isError: true });
      return;
    }
    setBusyKey(key);
    setMessage(null);
    try {
      await uploadContractTemplate(key, file);
      setMessage({ key, text: "Đã cập nhật file mẫu.", isError: false });
      reload();
    } catch (err) {
      setMessage({ key, text: err instanceof Error ? err.message : "Tải file mẫu thất bại.", isError: true });
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="mb-4 flex items-center gap-2">
        <FileText className="h-4.5 w-4.5 text-vnpt" />
        <h2 className="text-sm font-bold text-slate-900">Mẫu hợp đồng (7 mẫu cố định)</h2>
      </div>

      {loading ? (
        <p className="text-xs text-slate-400">Đang tải...</p>
      ) : (
        <div className="space-y-3">
          {templates.map((tpl) => (
            <div key={tpl.key} className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-1 items-center gap-2">
                  <input
                    value={labelDrafts[tpl.key] ?? tpl.label}
                    onChange={(e) =>
                      setLabelDrafts((prev) => ({ ...prev, [tpl.key]: e.target.value }))
                    }
                    className="h-9 w-full max-w-xs rounded-lg border border-slate-200 px-2.5 text-sm focus:border-vnpt focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRename(tpl.key)}
                    disabled={busyKey !== null || labelDrafts[tpl.key] === tpl.label}
                    className="h-9 shrink-0 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Đổi tên
                  </button>
                  {!tpl.available && (
                    <span className="shrink-0 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                      Chưa có mẫu
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={!tpl.available || downloadingKey !== null}
                    onClick={() => handleDownload(tpl.key, tpl.file || `${tpl.key}.docx`)}
                    className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {downloadingKey === tpl.key ? "Đang tải..." : "Tải file mẫu hiện tại"}
                  </button>
                  <label className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-vnpt px-3.5 text-xs font-bold text-vnpt hover:bg-sky-50">
                    {busyKey === tpl.key ? "Đang tải lên..." : "Thay file mẫu"}
                    <input
                      type="file"
                      accept=".docx"
                      className="hidden"
                      disabled={busyKey !== null}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUpload(tpl.key, file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>
              {message?.key === tpl.key && (
                <p className={`mt-1 text-xs ${message.isError ? "text-rose-600" : "text-emerald-600"}`}>
                  {message.text}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-400">
        Nên bấm <strong>Tải file mẫu hiện tại</strong> trước để xem đúng các biến đang dùng, chỉnh sửa trực tiếp
        trên file đó rồi upload lại — không soạn file hoàn toàn mới. Đổi tên chỉ đổi tên hiển thị ở danh sách chọn
        mẫu khi tạo Đơn hàng. Thay file mẫu áp dụng ngay cho các mẫu &quot;Chưa có mẫu&quot; lẫn mẫu đã có sẵn, kể cả
        Fiber (Mẫu 05), BHXH, Chữ ký số + BHXH.
      </p>
    </div>
  );
}

const DEFAULT_PAYMENT_BENEFICIARY = "VNPT thành phố Hồ Chí Minh";
const DEFAULT_PAYMENT_ACCOUNT_NO = "1058561111";
const DEFAULT_PAYMENT_BANK_NAME = "TMCP Ngoại Thương Việt Nam – CN TP.HCM. (VietcomBank)";
const DEFAULT_PAYMENT_SIGNER_NAME = "Lê Văn Thuần";

type EmailProvider = "gmail" | "outlook" | "other";

const EMAIL_PROVIDER_PRESETS: Record<"gmail" | "outlook", { host: string; port: string }> = {
  gmail: { host: "smtp.gmail.com", port: "465" },
  outlook: { host: "smtp.office365.com", port: "587" },
};

interface FormState {
  smtpMode: SmtpMode;
  emailProvider: EmailProvider;
  smtpHost: string;
  smtpPort: string;
  smtpUser: string;
  smtpPass: string;
  smtpFromName: string;
  smtpFromEmail: string;
  zaloOaId: string;
  zaloOaToken: string;
  paymentBeneficiary: string;
  paymentAccountNo: string;
  paymentBankName: string;
  paymentSignerName: string;
  econtractTaxCode: string;
  econtractAddress: string;
  econtractBusinessRegNo: string;
  econtractBusinessRegIssuePlace: string;
  econtractBusinessRegIssueDate: string;
  econtractSignerTitle: string;
  econtractPhone: string;
}

const EMPTY_FORM: FormState = {
  smtpMode: "domain",
  emailProvider: "gmail",
  smtpHost: "",
  smtpPort: "",
  smtpUser: "",
  smtpPass: "",
  smtpFromName: "VNPT Nam Sài Gòn",
  smtpFromEmail: "",
  zaloOaId: "",
  zaloOaToken: "",
  paymentBeneficiary: DEFAULT_PAYMENT_BENEFICIARY,
  paymentAccountNo: DEFAULT_PAYMENT_ACCOUNT_NO,
  paymentBankName: DEFAULT_PAYMENT_BANK_NAME,
  paymentSignerName: DEFAULT_PAYMENT_SIGNER_NAME,
  econtractTaxCode: "",
  econtractAddress: "",
  econtractBusinessRegNo: "",
  econtractBusinessRegIssuePlace: "",
  econtractBusinessRegIssueDate: "",
  econtractSignerTitle: "",
  econtractPhone: "",
};

export default function SystemSettingsPage() {
  const { user } = useAuth();
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [testTo, setTestTo] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const isAdmin = user?.role === "Admin";

  useEffect(() => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }

    let isMounted = true;

    async function loadSettings() {
      setLoading(true);
      setError(null);
      try {
        const data = await getSystemSettings();
        if (isMounted) {
          setSettings(data);
          const detectedProvider: EmailProvider =
            data.smtpHost === EMAIL_PROVIDER_PRESETS.gmail.host
              ? "gmail"
              : data.smtpHost === EMAIL_PROVIDER_PRESETS.outlook.host
                ? "outlook"
                : "other";
          setForm({
            smtpMode: data.smtpMode || "domain",
            emailProvider: detectedProvider,
            smtpHost: data.smtpHost,
            smtpPort: data.smtpPort ? String(data.smtpPort) : "",
            smtpUser: data.smtpUser,
            smtpPass: "",
            smtpFromName: data.smtpFromName || "VNPT Nam Sài Gòn",
            smtpFromEmail: data.smtpFromEmail || "",
            zaloOaId: data.zaloOaId,
            zaloOaToken: "",
            paymentBeneficiary: data.paymentBeneficiary || DEFAULT_PAYMENT_BENEFICIARY,
            paymentAccountNo: data.paymentAccountNo || DEFAULT_PAYMENT_ACCOUNT_NO,
            paymentBankName: data.paymentBankName || DEFAULT_PAYMENT_BANK_NAME,
            paymentSignerName: data.paymentSignerName || DEFAULT_PAYMENT_SIGNER_NAME,
            econtractTaxCode: data.econtractTaxCode || "",
            econtractAddress: data.econtractAddress || "",
            econtractBusinessRegNo: data.econtractBusinessRegNo || "",
            econtractBusinessRegIssuePlace: data.econtractBusinessRegIssuePlace || "",
            econtractBusinessRegIssueDate: data.econtractBusinessRegIssueDate || "",
            econtractSignerTitle: data.econtractSignerTitle || "",
            econtractPhone: data.econtractPhone || "",
          });
        }
      } catch (err) {
        if (isMounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Không thể tải Cài đặt hệ thống. Vui lòng thử lại."
          );
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadSettings();

    return () => {
      isMounted = false;
    };
  }, [isAdmin]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    try {
      const updated = await updateSystemSettings({
        smtpMode: form.smtpMode,
        smtpHost: form.smtpHost,
        smtpPort: form.smtpPort ? Number(form.smtpPort) : undefined,
        smtpUser: form.smtpUser,
        smtpPass: form.smtpPass || undefined,
        smtpFromName: form.smtpFromName,
        smtpFromEmail: form.smtpFromEmail,
        zaloOaId: form.zaloOaId,
        zaloOaToken: form.zaloOaToken || undefined,
        paymentBeneficiary: form.paymentBeneficiary,
        paymentAccountNo: form.paymentAccountNo,
        paymentBankName: form.paymentBankName,
        paymentSignerName: form.paymentSignerName,
        econtractTaxCode: form.econtractTaxCode,
        econtractAddress: form.econtractAddress,
        econtractBusinessRegNo: form.econtractBusinessRegNo,
        econtractBusinessRegIssuePlace: form.econtractBusinessRegIssuePlace,
        econtractBusinessRegIssueDate: form.econtractBusinessRegIssueDate,
        econtractSignerTitle: form.econtractSignerTitle,
        econtractPhone: form.econtractPhone,
      });
      setSettings(updated);
      setForm((prev) => ({ ...prev, smtpPass: "", zaloOaToken: "" }));
      setSaveSuccess(true);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Lưu Cài đặt hệ thống thất bại."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSendTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await sendTestEmail(testTo, {
        smtpMode: form.smtpMode,
        smtpHost: form.smtpHost,
        smtpPort: form.smtpPort ? Number(form.smtpPort) : undefined,
        smtpUser: form.smtpUser,
        smtpPass: form.smtpPass || undefined,
        smtpFromName: form.smtpFromName,
        smtpFromEmail: form.smtpFromEmail,
      });
      if (result.sent) {
        setTestResult({ ok: true, message: "Đã gửi, kiểm tra hộp thư (cả mục Spam)." });
      } else {
        setTestResult({ ok: false, message: result.error || "Gửi thử thất bại." });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "Gửi thử thất bại.",
      });
    } finally {
      setTesting(false);
    }
  }

  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50/70 px-6 py-10 text-center">
        <ShieldAlert className="h-6 w-6 text-rose-500" />
        <p className="text-sm font-medium text-rose-700">
          Chỉ Admin được phép xem và cập nhật Cài đặt hệ thống.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-10 text-sm text-slate-500">
        Đang tải Cài đặt hệ thống...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50/70 px-6 py-10 text-center">
        <AlertTriangle className="h-6 w-6 text-rose-500" />
        <p className="text-sm font-medium text-rose-700">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-bold text-slate-900">Cài đặt hệ thống</h1>
        <p className="text-sm text-slate-500">
          Cấu hình gửi thông báo qua Email (SMTP) và Zalo OA ngay trong CMS — không
          cần sửa file .env trên server.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* SMTP */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex items-center gap-2">
            <Mail className="h-4.5 w-4.5 text-vnpt" />
            <h2 className="text-sm font-bold text-slate-900">Email / SMTP</h2>
          </div>

          <div className="mb-4 flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="radio"
                name="smtpMode"
                checked={form.smtpMode === "normal"}
                onChange={() =>
                  setForm((prev) => ({
                    ...prev,
                    smtpMode: "normal",
                    smtpHost: EMAIL_PROVIDER_PRESETS[prev.emailProvider === "outlook" ? "outlook" : "gmail"].host,
                    smtpPort: EMAIL_PROVIDER_PRESETS[prev.emailProvider === "outlook" ? "outlook" : "gmail"].port,
                    emailProvider: prev.emailProvider === "outlook" ? "outlook" : "gmail",
                  }))
                }
              />
              Email thường (Gmail, Outlook…)
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="radio"
                name="smtpMode"
                checked={form.smtpMode === "domain"}
                onChange={() => setForm((prev) => ({ ...prev, smtpMode: "domain" }))}
              />
              Email domain riêng
            </label>
          </div>

          {form.smtpMode === "normal" ? (
            <>
              <div className="mb-3">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nhà cung cấp
                </label>
                <select
                  value={form.emailProvider === "other" ? "gmail" : form.emailProvider}
                  onChange={(e) => {
                    const provider = e.target.value as "gmail" | "outlook";
                    setForm((prev) => ({
                      ...prev,
                      emailProvider: provider,
                      smtpHost: EMAIL_PROVIDER_PRESETS[provider].host,
                      smtpPort: EMAIL_PROVIDER_PRESETS[provider].port,
                    }));
                  }}
                  className="w-full max-w-xs rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
                >
                  <option value="gmail">Gmail</option>
                  <option value="outlook">Outlook / Office 365</option>
                </select>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Host
                  </label>
                  <input
                    value={form.smtpHost}
                    disabled
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Port
                  </label>
                  <input
                    value={form.smtpPort}
                    disabled
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Email đăng nhập
                  </label>
                  <input
                    value={form.smtpUser}
                    onChange={(e) =>
                      setForm({ ...form, smtpUser: e.target.value, smtpFromEmail: e.target.value })
                    }
                    placeholder="ten-cong-ty@gmail.com"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Mật khẩu ứng dụng{" "}
                    {settings?.smtpPassSet && (
                      <span className="font-normal text-emerald-600">(đã có — để trống nếu giữ nguyên)</span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={form.smtpPass}
                    onChange={(e) => setForm({ ...form, smtpPass: e.target.value })}
                    placeholder={settings?.smtpPassSet ? "••••••••" : ""}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Tên hiển thị
                  </label>
                  <input
                    value={form.smtpFromName}
                    onChange={(e) => setForm({ ...form, smtpFromName: e.target.value })}
                    placeholder="VNPT Nam Sài Gòn"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
                  />
                </div>
              </div>
              <p className="mt-3 text-xs font-medium text-amber-700">
                Gmail cần <strong>Mật khẩu ứng dụng</strong> (App Password), không dùng mật khẩu đăng nhập.
              </p>
            </>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Host
                </label>
                <input
                  value={form.smtpHost}
                  onChange={(e) => setForm({ ...form, smtpHost: e.target.value })}
                  placeholder="smtp.vnptnamsaigon.vn"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Port
                </label>
                <input
                  value={form.smtpPort}
                  onChange={(e) => setForm({ ...form, smtpPort: e.target.value })}
                  placeholder="587"
                  inputMode="numeric"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Tài khoản
                </label>
                <input
                  value={form.smtpUser}
                  onChange={(e) => setForm({ ...form, smtpUser: e.target.value })}
                  placeholder="noreply@vnptnamsaigon.vn"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Mật khẩu{" "}
                  {settings?.smtpPassSet && (
                    <span className="font-normal text-emerald-600">(đã có — để trống nếu giữ nguyên)</span>
                  )}
                </label>
                <input
                  type="password"
                  value={form.smtpPass}
                  onChange={(e) => setForm({ ...form, smtpPass: e.target.value })}
                  placeholder={settings?.smtpPassSet ? "••••••••" : ""}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Email gửi đi
                </label>
                <input
                  value={form.smtpFromEmail}
                  onChange={(e) => setForm({ ...form, smtpFromEmail: e.target.value })}
                  placeholder="noreply@vnptnamsaigon.vn"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Tên hiển thị
                </label>
                <input
                  value={form.smtpFromName}
                  onChange={(e) => setForm({ ...form, smtpFromName: e.target.value })}
                  placeholder="VNPT Nam Sài Gòn"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="mt-5 border-t border-slate-100 pt-4">
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Gửi thử tới
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                value={testTo}
                onChange={(e) => setTestTo(e.target.value)}
                placeholder="ban@example.com"
                className="w-full max-w-xs rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSendTest}
                disabled={testing || !testTo}
                className="flex items-center gap-1.5 rounded-lg border border-vnpt px-4 py-2 text-sm font-semibold text-vnpt hover:bg-blue-50 disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {testing ? "Đang gửi..." : "Gửi thử"}
              </button>
            </div>
            {testResult && (
              <p
                className={`mt-2 text-sm ${testResult.ok ? "text-emerald-600" : "text-rose-600"}`}
              >
                {testResult.message}
              </p>
            )}
          </div>
        </div>

        {/* Zalo OA */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex items-center gap-2">
            <MessageSquare className="h-4.5 w-4.5 text-vnpt" />
            <h2 className="text-sm font-bold text-slate-900">Zalo OA</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Zalo OA ID
              </label>
              <input
                value={form.zaloOaId}
                onChange={(e) => setForm({ ...form, zaloOaId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Zalo OA Token{" "}
                {settings?.zaloOaTokenSet && (
                  <span className="font-normal text-emerald-600">(đã có — để trống nếu giữ nguyên)</span>
                )}
              </label>
              <input
                type="password"
                value={form.zaloOaToken}
                onChange={(e) => setForm({ ...form, zaloOaToken: e.target.value })}
                placeholder={settings?.zaloOaTokenSet ? "••••••••" : ""}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-400">
            Chưa có Token thật: hệ thống chỉ ghi log mô phỏng, không gửi Zalo thật.
          </p>
        </div>

        {/* Thông tin trên đề nghị thanh toán */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex items-center gap-2">
            <CreditCard className="h-4.5 w-4.5 text-vnpt" />
            <h2 className="text-sm font-bold text-slate-900">
              Thông tin trên đề nghị thanh toán
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Đơn vị thụ hưởng
              </label>
              <input
                value={form.paymentBeneficiary}
                onChange={(e) =>
                  setForm({ ...form, paymentBeneficiary: e.target.value })
                }
                placeholder="VNPT thành phố Hồ Chí Minh"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Số tài khoản
              </label>
              <input
                value={form.paymentAccountNo}
                onChange={(e) =>
                  setForm({ ...form, paymentAccountNo: e.target.value })
                }
                placeholder="1058561111"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Ngân hàng
              </label>
              <input
                value={form.paymentBankName}
                onChange={(e) =>
                  setForm({ ...form, paymentBankName: e.target.value })
                }
                placeholder="TMCP Ngoại Thương Việt Nam – CN TP.HCM. (VietcomBank)"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Người ký đại diện
              </label>
              <input
                value={form.paymentSignerName}
                onChange={(e) =>
                  setForm({ ...form, paymentSignerName: e.target.value })
                }
                placeholder="Lê Văn Thuần"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-400">
            Thông tin này được tự động điền vào văn bản Đề nghị thanh toán khi xuất file Word.
          </p>
        </div>

        {/* Bên B dùng khi xuất Excel eContract (VNPT) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex items-center gap-2">
            <FileSpreadsheet className="h-4.5 w-4.5 text-vnpt" />
            <h2 className="text-sm font-bold text-slate-900">
              Thông tin Bên B (VNPT) cho Excel eContract
            </h2>
          </div>
          <p className="mb-3 text-xs text-slate-500">
            Dùng khi xuất file Excel hợp đồng theo đúng tên biến hệ thống eContract của VNPT (nút
            &quot;Excel eContract&quot; ở trang Hợp đồng), để import thẳng lên hệ thống đó. Field nào
            để trống thì khi xuất ra cũng để trống, không tự điền giá trị khác.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Mã số thuế</label>
              <input
                value={form.econtractTaxCode}
                onChange={(e) => setForm({ ...form, econtractTaxCode: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Địa chỉ</label>
              <input
                value={form.econtractAddress}
                onChange={(e) => setForm({ ...form, econtractAddress: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Số giấy CN ĐKDN
              </label>
              <input
                value={form.econtractBusinessRegNo}
                onChange={(e) => setForm({ ...form, econtractBusinessRegNo: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Nơi cấp giấy CN ĐKDN
              </label>
              <input
                value={form.econtractBusinessRegIssuePlace}
                onChange={(e) => setForm({ ...form, econtractBusinessRegIssuePlace: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Ngày cấp giấy CN ĐKDN
              </label>
              <input
                value={form.econtractBusinessRegIssueDate}
                onChange={(e) => setForm({ ...form, econtractBusinessRegIssueDate: e.target.value })}
                placeholder="VD: 19/10/2020"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Chức vụ người đại diện
              </label>
              <input
                value={form.econtractSignerTitle}
                onChange={(e) => setForm({ ...form, econtractSignerTitle: e.target.value })}
                placeholder="VD: Phó Giám đốc"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Số điện thoại</label>
              <input
                value={form.econtractPhone}
                onChange={(e) => setForm({ ...form, econtractPhone: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none"
              />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-400">
            Tên doanh nghiệp, người đại diện, số tài khoản, ngân hàng dùng chung với mục &quot;Thông
            tin trên đề nghị thanh toán&quot; ở trên — không phải nhập lại.
          </p>
        </div>

        {saveError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {saveError}
          </div>
        )}
        {saveSuccess && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Đã lưu Cài đặt hệ thống.
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-vnpt px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0066a6] disabled:opacity-60"
          >
            {saving ? "Đang lưu..." : "Lưu Cài đặt"}
          </button>
        </div>
      </form>

      <TemplateUploadSection />

      <ContractTemplateSection />
    </div>
  );
}
