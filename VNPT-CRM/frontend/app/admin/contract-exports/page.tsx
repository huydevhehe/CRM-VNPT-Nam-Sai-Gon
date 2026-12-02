"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Download, Eye, FileSpreadsheet, FileText, RefreshCw, Trash2 } from "lucide-react";
import DataTable, { Column } from "@/components/admin/shared/DataTable";
import ConfirmDeleteDialog from "@/components/admin/shared/ConfirmDeleteDialog";
import ContractExportPreviewModal from "@/components/admin/contract/ContractExportPreviewModal";
import {
  deleteContract,
  downloadContractExportFile,
  downloadEcontractExcel,
  fetchContractSignedFileBlob,
  getContracts,
  getContractTemplates,
  type ContractExportFormat,
} from "@/lib/api/contracts.api";
import { useAuth } from "@/lib/auth/auth-context";
import type { ContractRecord, ContractTemplateOption } from "@/lib/crm/types/crm.types";

export default function ContractExportsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "Admin";

  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [templates, setTemplates] = useState<ContractTemplateOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [previewOrder, setPreviewOrder] = useState<ContractRecord | null>(null);
  const [deletingOrder, setDeletingOrder] = useState<ContractRecord | null>(null);
  const [deleteBlockedReason, setDeleteBlockedReason] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [contractsData, templatesData] = await Promise.all([getContracts(), getContractTemplates()]);
      setContracts(contractsData);
      setTemplates(templatesData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải dữ liệu");
    } finally {
      setLoading(false);
    }
  }

  const templateLabel = useMemo(() => {
    const map = new Map(templates.map((t) => [t.key, t.label]));
    return (key: string | null | undefined) => (key ? (map.get(key) ?? key) : "—");
  }, [templates]);

  // Chỉ những đơn đã chọn mẫu hợp đồng mới coi là "đã xuất hợp đồng" — đơn cũ
  // hoặc chưa chọn mẫu thì chưa có hợp đồng nào xuất ra.
  const issued = useMemo(() => contracts.filter((c) => c.contractTemplate), [contracts]);

  async function handleDownload(contractId: string, transactionCode: string, format: ContractExportFormat) {
    setDownloadingId(contractId);
    setDownloadError(null);
    try {
      const blob = await downloadContractExportFile(contractId, format);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Hop-dong_${transactionCode}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Không thể tải file");
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleDownloadEcontractExcel(contractId: string, transactionCode: string) {
    setDownloadingId(contractId);
    setDownloadError(null);
    try {
      const blob = await downloadEcontractExcel(contractId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `eContract_${transactionCode}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Không thể tải file");
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleViewSignedFile(fileId: string) {
    try {
      const blob = await fetchContractSignedFileBlob(fileId);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Không xem được file");
    }
  }

  async function handleConfirmDelete() {
    if (!deletingOrder) return;
    await deleteContract(deletingOrder.id);
    setContracts((prev) => prev.filter((row) => row.id !== deletingOrder.id));
    setDeletingOrder(null);
  }

  const columns: Column<ContractRecord>[] = [
    {
      header: "Số hợp đồng",
      accessorKey: "contractNumber",
      cell: (item) => (
        <span className="font-mono font-bold text-vnpt">{item.contractNumber || "—"}</span>
      ),
    },
    {
      header: "Mã giao dịch",
      accessorKey: "transactionCode",
      cell: (item) => <span className="font-mono text-slate-700">{item.transactionCode}</span>,
    },
    {
      header: "Khách hàng",
      accessorKey: "customerName",
      cell: (item) => <span className="font-medium text-slate-900">{item.customerName || "—"}</span>,
    },
    {
      header: "Mẫu hợp đồng",
      accessorKey: "contractTemplate",
      cell: (item) => <span className="text-slate-700">{templateLabel(item.contractTemplate)}</span>,
    },
    {
      header: "Ngày ký",
      accessorKey: "signedDate",
      cell: (item) => <span className="text-slate-500">{item.signedDate || "—"}</span>,
    },
    {
      header: "File hợp đồng đã ký",
      accessorKey: "signedFile",
      width: 170,
      cell: (item) =>
        item.signedFile ? (
          <button
            type="button"
            onClick={() => handleViewSignedFile(item.signedFile!.id)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-vnpt hover:underline"
            title={item.signedFile.originalName}
          >
            <Eye className="h-3.5 w-3.5" />
            Xem file ký
          </button>
        ) : (
          <span className="text-xs text-slate-400">Chưa có</span>
        ),
    },
    {
      header: "Thao tác",
      accessorKey: "id",
      cell: (item) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPreviewOrder(item)}
            className="flex h-7 items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 text-xs font-semibold text-violet-700 hover:bg-violet-100"
            title="Xem trước hợp đồng"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Xem</span>
          </button>
          <button
            type="button"
            disabled={downloadingId !== null}
            onClick={() => handleDownload(item.id, item.transactionCode, "docx")}
            className="flex h-7 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-60"
            title="Tải file Word"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{downloadingId === item.id ? "Đang tải..." : "Word"}</span>
          </button>
          <button
            type="button"
            disabled={downloadingId !== null}
            onClick={() => handleDownload(item.id, item.transactionCode, "pdf")}
            className="flex h-7 items-center gap-1 rounded-lg border border-vnpt px-2 text-xs font-semibold text-vnpt hover:bg-sky-50 disabled:opacity-60"
            title="Tải file PDF"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            disabled={downloadingId !== null}
            onClick={() => handleDownloadEcontractExcel(item.id, item.transactionCode)}
            className="flex h-7 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
            title="Tải Excel theo biến hệ thống eContract VNPT, để import thẳng lên hệ thống đó"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Excel eContract</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setDeleteBlockedReason(null);
                setDeletingOrder(item);
              }}
              className="flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              title="Xóa dữ liệu (vd đơn test)"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Hợp đồng</h2>
          <p className="text-xs text-slate-500">
            Danh sách các hợp đồng đã xuất ra từ mẫu — tải lại file Word/PDF bất kỳ lúc nào
          </p>
        </div>
        <button
          onClick={loadData}
          className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Làm mới</span>
        </button>
      </div>

      {downloadError && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>{downloadError}</span>
        </div>
      )}

      {error ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50/70 px-6 py-10 text-center">
          <AlertTriangle className="h-6 w-6 text-rose-500" />
          <p className="text-sm font-semibold text-rose-700">Không thể tải dữ liệu</p>
          <p className="text-xs text-rose-600">{error}</p>
        </div>
      ) : loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-10 text-sm text-slate-500">
          Đang tải danh sách hợp đồng...
        </div>
      ) : (
        <DataTable
          title="Danh sách hợp đồng đã xuất"
          subtitle="Chỉ hiện đơn hàng đã chọn mẫu hợp đồng (đã xuất ít nhất 1 lần)"
          columns={columns}
          data={issued}
          searchPlaceholder="Tìm theo số hợp đồng, mã giao dịch, khách hàng..."
          exportFileName="vnpt_hop_dong"
          pagination
        />
      )}

      {previewOrder && (
        <ContractExportPreviewModal order={previewOrder} onClose={() => setPreviewOrder(null)} />
      )}

      <ConfirmDeleteDialog
        open={Boolean(deletingOrder)}
        title="Xóa dữ liệu hợp đồng"
        description={
          deletingOrder ? (
            <>
              Xóa đơn <strong>{deletingOrder.transactionCode}</strong> của khách{" "}
              <strong>{deletingOrder.customerName}</strong>? Toàn bộ dòng dịch vụ/thiết bị, lịch sử thu tiền
              và lịch sử xuất đề nghị thanh toán của đơn này sẽ bị xóa theo.
            </>
          ) : (
            ""
          )
        }
        blockedReason={deleteBlockedReason}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingOrder(null)}
      />
    </div>
  );
}
