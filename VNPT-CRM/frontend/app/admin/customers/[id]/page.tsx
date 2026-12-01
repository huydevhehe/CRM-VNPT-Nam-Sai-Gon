"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  User,
  Pencil,
  Trash2,
  AlertTriangle,
  Layers,
  CalendarClock,
  ClipboardList,
  CheckCircle2,
  Wallet,
  Banknote,
  Hourglass,
  FileText,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";
import StatusBadge from "@/components/admin/shared/StatusBadge";
import ConfirmDeleteDialog from "@/components/admin/shared/ConfirmDeleteDialog";
import { formatChannelDetail } from "@/lib/crm/channel-detail";
import {
  CustomerRecord,
  TerritoryRecord,
  ServiceRecord,
} from "@/lib/crm/types/crm.types";
import { getCustomer, updateCustomer, deleteCustomer, getCtvOptions, CtvOption } from "@/lib/api/customers.api";
import { getStaff } from "@/lib/api/staff.api";
import { computeCustomerStats, formatVnd } from "@/lib/customer-stats";
import { getTerritories } from "@/lib/api/territories.api";
import { getCustomerTeams, CustomerTeamRecord } from "@/lib/api/customer-teams.api";
import { getContracts } from "@/lib/api/contracts.api";
import { ContractRecord } from "@/lib/crm/types/crm.types";
import { CUSTOMER_GROUP_LABEL, DOCUMENT_TYPE_LABEL } from "@/lib/crm/constants/org.constants";
import { useAuth } from "@/lib/auth/auth-context";
import CustomerForm, {
  CustomerFormValues,
  customerToFormValues,
  ctvOptionsWithCurrent,
  buildChannelPatch,
} from "@/components/admin/customer/CustomerForm";
import CustomerDocuments from "@/components/admin/customer/CustomerDocuments";
import CustomerServices from "@/components/admin/customer/CustomerServices";
import InvoicePortalInfo from "@/components/admin/customer/InvoicePortalInfo";
import QuoteModal from "@/components/admin/customer/QuoteModal";

export default function CustomerDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const customerId = params.id;
  const { user } = useAuth();
  const isAdmin = user?.role === "Admin";

  const [customer, setCustomer] = useState<CustomerRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [territories, setTerritories] = useState<TerritoryRecord[]>([]);
  const [teams, setTeams] = useState<CustomerTeamRecord[]>([]);
  const [contracts, setContracts] = useState<ContractRecord[] | null>(null);
  const [services, setServices] = useState<ServiceRecord[] | null>(null);
  const [staffNames, setStaffNames] = useState<string[]>([]);
  const [ctvOptions, setCtvOptions] = useState<CtvOption[]>([]);

  const [showEdit, setShowEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showQuote, setShowQuote] = useState(false);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await getCustomer(customerId);
        if (isMounted) setCustomer(data);
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : "Không thể tải thông tin khách hàng");
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    })();

    getTerritories()
      .then((t) => isMounted && setTerritories(t))
      .catch(() => {});
    getCustomerTeams()
      .then((t) => isMounted && setTeams(t))
      .catch(() => {});
    getContracts()
      .then((c) => isMounted && setContracts(c))
      .catch(() => isMounted && setContracts([]));
    getStaff()
      .then((staff) => {
        if (isMounted) {
          setStaffNames(
            Array.from(new Set(staff.filter((s) => s.status === "Đang hoạt động").map((s) => s.name)))
          );
        }
      })
      .catch(() => {});
    getCtvOptions()
      .then((options) => isMounted && setCtvOptions(options))
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [customerId]);

  const canEdit =
    isAdmin ||
    (customer && user?.name && [customer.amStaff, customer.amCaringStaff].includes(user.name));

  async function handleEditSubmit(values: CustomerFormValues) {
    if (!customer) return;
    setEditError(null);
    setSubmitting(true);
    try {
      const channelPatch = buildChannelPatch(customer, values);
      const updated = await updateCustomer(customerId, {
        name: values.name,
        identityCode: values.identityCode || undefined,
        type: values.type,
        customerGroup: values.customerGroup,
        customerCode: values.customerCode || undefined,
        status: values.status || undefined,
        teamId: values.teamId || undefined,
        amStaff: values.amStaff || undefined,
        amCaringStaff: values.amCaringStaff || undefined,
        territoryId: values.territoryId || undefined,
        phone: values.phone || undefined,
        address: values.address || undefined,
        note: values.note || undefined,
        contactName: values.contactName || undefined,
        contactEmail: values.contactEmail || undefined,
        contactTitle: values.contactTitle || undefined,
        billingName: values.billingName || undefined,
        billingPhone: values.billingPhone || undefined,
        billingEmail: values.billingEmail || undefined,
        representativeName: values.representativeName || undefined,
        representativeTitle: values.representativeTitle || undefined,
        representativeIdNumber: values.representativeIdNumber || undefined,
        representativeIdIssuedAt: values.representativeIdIssuedAt || undefined,
        representativeIdIssuedPlace: values.representativeIdIssuedPlace || undefined,
        documentType: values.documentType || undefined,
        identityIssuedAt: values.identityIssuedAt || undefined,
        identityIssuedPlace: values.identityIssuedPlace || undefined,
        identityExpiry: values.identityExpiry || undefined,
        dateOfBirth: values.dateOfBirth || undefined,
        paymentCode: values.paymentCode || undefined,
        contractCode: values.contractCode || undefined,
        ...channelPatch,
      });
      setCustomer(updated);
      setShowEdit(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Không thể sửa khách hàng");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    await deleteCustomer(customerId);
    router.push("/admin/customers");
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-10 text-sm text-slate-500">
        Đang tải thông tin khách hàng...
      </div>
    );
  }

  if (error || !customer) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50/70 px-6 py-10 text-center">
        <AlertTriangle className="h-6 w-6 text-rose-500" />
        <p className="text-sm font-semibold text-rose-700">Không thể tải khách hàng</p>
        <p className="text-xs text-rose-600">{error || "Không tìm thấy khách hàng"}</p>
        <Link href="/admin/customers" className="mt-2 text-xs font-semibold text-vnpt hover:underline">
          Về danh sách khách hàng
        </Link>
      </div>
    );
  }

  const customerContracts = (contracts ?? []).filter((c) => c.customerId === customerId);
  const stats =
    services && contracts ? computeCustomerStats(services, customerContracts) : null;
  const statValue = (render: (s: NonNullable<typeof stats>) => string) => (stats ? render(stats) : "—");

  return (
    <div className="space-y-6">
      <button
        onClick={() => router.push("/admin/customers")}
        className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-vnpt"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Về danh sách khách hàng
      </button>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-lg font-bold text-vnpt">
            {customer.name.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{customer.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                {customer.type === "Doanh nghiệp" ? (
                  <Building2 className="h-3 w-3" />
                ) : (
                  <User className="h-3 w-3" />
                )}
                {customer.type}
              </span>
              <StatusBadge
                status={CUSTOMER_GROUP_LABEL[customer.group] ?? customer.group}
                variant={customer.group === "Tự phát triển" ? "green" : "blue"}
              />
              {customer.territoryName && (
                <StatusBadge status={customer.territoryName} variant="slate" />
              )}
              {customer.teamName && <StatusBadge status={customer.teamName} variant="amber" />}
            </div>
          </div>
        </div>
        <div className="flex gap-2 self-start sm:self-auto">
          <button
            onClick={() => setShowQuote(true)}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-vnpt px-3.5 text-xs font-bold text-vnpt hover:bg-sky-50"
          >
            <FileText className="h-4 w-4" />
            Lập báo giá
          </button>
          {canEdit && (
            <button
              onClick={() => {
                setEditError(null);
                setShowEdit(true);
              }}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-vnpt px-3.5 text-xs font-bold text-white shadow-xs hover:bg-vnpt-dark"
            >
              <Pencil className="h-4 w-4" />
              Sửa thông tin
            </button>
          )}
          {isAdmin && (
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 text-xs font-bold text-rose-600 hover:bg-rose-50"
            >
              <Trash2 className="h-4 w-4" />
              Xóa
            </button>
          )}
        </div>
      </div>

      {/* Thống kê nhanh */}
      <section aria-label="Thống kê khách hàng" className="space-y-3">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard
            icon={Layers}
            label="Dịch vụ đang dùng"
            value={statValue((s) => String(s.activeServices))}
            hint="Còn hạn"
          />
          <StatCard
            icon={CalendarClock}
            label="Sắp hết hạn"
            value={statValue((s) => String(s.expiringServices))}
            hint="Trong 30 ngày tới"
            tone={stats && stats.expiringServices > 0 ? "amber" : "default"}
          />
          <StatCard
            icon={ClipboardList}
            label="Tổng số đơn hàng"
            value={statValue((s) => String(s.totalOrders))}
          />
          <StatCard
            icon={CheckCircle2}
            label="Đã triển khai hoàn tất"
            value={statValue((s) => String(s.completedOrders))}
            hint="Số đơn"
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard
            icon={Wallet}
            label="Tổng giá trị đơn hàng"
            value={statValue((s) => formatVnd(s.totalValue))}
          />
          <StatCard
            icon={Banknote}
            label="Đã thu"
            value={statValue((s) => formatVnd(s.collected))}
            tone="green"
          />
          <StatCard
            icon={Hourglass}
            label="Còn phải thu"
            value={statValue((s) => formatVnd(s.outstanding))}
            hint="Tổng giá trị − đã thu"
            tone={stats && stats.outstanding > 0 ? "rose" : "default"}
          />
        </div>
      </section>

      {/* Thông tin chung / Đại diện pháp luật / Liên hệ / Thanh toán — 1 hàng 4 cột */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <InfoColumn title="Thông tin chung">
          <InfoItem label="Mã khách hàng" value={customer.customerCode} />
          <InfoItem label="Mã hợp đồng" value={customer.contractCode} />
          <InfoItem label="MST / CCCD" value={customer.identityCode} />
          <InfoItem
            label="Loại giấy tờ"
            value={customer.documentType ? DOCUMENT_TYPE_LABEL[customer.documentType] : undefined}
          />
          <InfoItem label="Ngày sinh / Ngày thành lập" value={customer.dateOfBirth} />
          <InfoItem label="Ngày cấp (MST/CCCD)" value={customer.identityIssuedAt} />
          <InfoItem label="Ngày hết hạn" value={customer.identityExpiry} />
          <InfoItem label="Nơi cấp" value={customer.identityIssuedPlace} />
          <InfoItem label="Trạng thái" value={customer.status} />
          <InfoItem label="Kênh bán" value={customer.salesChannel} />
          <InfoItem
            label="Chi tiết kênh"
            value={
              formatChannelDetail(
                customer.salesChannel || "",
                customer.channelSourceName,
                customer.referredByCtvName
              ) === "—"
                ? undefined
                : formatChannelDetail(
                    customer.salesChannel || "",
                    customer.channelSourceName,
                    customer.referredByCtvName
                  )
            }
          />
          <InfoItem label="AM phụ trách (bán hàng)" value={customer.amStaff} />
          <InfoItem label="AM chăm sóc (CSKH)" value={customer.amCaringStaff} />
          <InfoItem label="Team" value={customer.teamName} />
          <InfoItem
            label="CTV giới thiệu"
            value={
              customer.referredByCtvName
                ? `${customer.referredByCtvName}${
                    customer.referredByCtvCode ? ` (${customer.referredByCtvCode})` : ""
                  }`
                : undefined
            }
          />
          <InfoItem label="Địa chỉ" value={customer.address} />
          <InfoItem label="Ghi chú" value={customer.note} />
        </InfoColumn>

        <InfoColumn title="Đại diện pháp luật">
          <InfoItem label="Họ tên" value={customer.representativeName} />
          <InfoItem label="Chức vụ" value={customer.representativeTitle} />
          <InfoItem label="Số CCCD/Hộ chiếu" value={customer.representativeIdNumber} />
          <InfoItem label="Ngày cấp" value={customer.representativeIdIssuedAt} />
          <InfoItem label="Nơi cấp" value={customer.representativeIdIssuedPlace} />
        </InfoColumn>

        <InfoColumn title="Thông tin liên hệ">
          <InfoItem label="Họ tên" value={customer.contactName} />
          <InfoItem label="Chức vụ" value={customer.contactTitle} />
          <InfoItem label="Số điện thoại" value={customer.phone} />
          <InfoItem label="Email" value={customer.contactEmail} />
        </InfoColumn>

        <InfoColumn title="Thông tin thanh toán">
          <InfoItem label="Họ tên" value={customer.billingName} />
          <InfoItem label="Số điện thoại" value={customer.billingPhone} />
          <InfoItem label="Email" value={customer.billingEmail} />
          <InfoItem label="Mã TT" value={customer.paymentCode} />
        </InfoColumn>
      </div>

      {/* Giấy tờ đính kèm / Thông tin trang hóa đơn — 2 cột */}
      <CollapsibleSection title="Giấy tờ đính kèm">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <CustomerDocuments customerId={customerId} canDelete={isAdmin} />
          </div>
          <div>
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">
              Thông tin trang hóa đơn
            </h4>
            <InvoicePortalInfo services={services ?? []} isAdmin={isAdmin} />
          </div>
        </div>
      </CollapsibleSection>

      {/* Dịch vụ đang dùng */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Dịch vụ đang dùng</h3>
        <CustomerServices
          customerId={customerId}
          canManage={Boolean(canEdit)}
          onServicesChange={setServices}
        />
      </section>

      {/* Đơn hàng của khách */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Đơn hàng của khách</h3>
        {customerContracts.length === 0 ? (
          <p className="text-xs text-slate-400">Chưa có đơn hàng nào gắn với khách này</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Mã giao dịch</th>
                  <th className="px-3 py-2">Giá trị</th>
                  <th className="px-3 py-2">Triển khai</th>
                  <th className="px-3 py-2">Thanh toán</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customerContracts.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2 font-mono">{c.transactionCode}</td>
                    <td className="px-3 py-2">{c.totalValue.toLocaleString("vi-VN")} đ</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={c.deploymentStatus} />
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={c.paymentStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showEdit && (
        <CustomerForm
          mode="edit"
          initialValues={customerToFormValues(customer)}
          territories={territories}
          teams={teams}
          staffNames={staffNames}
          ctvOptions={ctvOptionsWithCurrent(ctvOptions, customer)}
          amStaffLocked={!isAdmin}
          amCaringLocked={!isAdmin && customer.amStaff !== user?.name}
          submitting={submitting}
          error={editError}
          onSubmit={handleEditSubmit}
          onCancel={() => setShowEdit(false)}
          customerId={customer.id}
          canDeleteDocuments={isAdmin}
        />
      )}

      <ConfirmDeleteDialog
        open={showDeleteConfirm}
        title="Xóa khách hàng"
        description={
          <>
            Xóa khách hàng <strong>{customer.name}</strong>? Giấy tờ đính kèm và dịch vụ nhập tay của khách sẽ bị xóa
            theo. Thao tác này không thể hoàn tác.
          </>
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />

      {showQuote && (
        <QuoteModal
          customerId={customer.id}
          customerName={customer.name}
          onClose={() => setShowQuote(false)}
        />
      )}
    </div>
  );
}

const STAT_TONE: Record<string, string> = {
  default: "bg-blue-50 text-vnpt",
  amber: "bg-amber-50 text-amber-600",
  green: "bg-emerald-50 text-emerald-600",
  rose: "bg-rose-50 text-rose-600",
};

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = "default",
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "amber" | "green" | "rose";
}) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${STAT_TONE[tone]}`}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
        <div className="mt-0.5 truncate text-base font-bold text-slate-900">{value}</div>
        {hint && <div className="text-[10px] text-slate-400">{hint}</div>}
      </div>
    </div>
  );
}

/** 1 cột trong layout "Thông tin chung / Đại diện pháp luật / Liên hệ / Thanh toán" (1 hàng 4 cột, luôn hiện, không gập). */
function InfoColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="mb-3 text-sm font-bold text-slate-900">{title}</h3>
      <div className="space-y-2.5 text-xs">{children}</div>
    </section>
  );
}

function InfoItem({
  label,
  value,
  className,
}: {
  label: string;
  value?: string | null;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-0.5 text-slate-800">{value || "—"}</div>
    </div>
  );
}

/** Mục có thể gập lại cho gọn trang — bấm tiêu đề mới hiện chi tiết bên trong. */
function CollapsibleSection({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-left"
      >
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <ChevronDown
          className={`h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && <div className="mt-3">{children}</div>}
    </section>
  );
}
