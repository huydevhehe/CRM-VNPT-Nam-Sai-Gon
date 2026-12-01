"use client";

import { useState, FormEvent } from "react";
import { X } from "lucide-react";
import {
  CustomerRecord,
  CustomerType,
  CustomerGroup,
  DocumentType,
  TerritoryRecord,
} from "@/lib/crm/types/crm.types";
import { CustomerTeamRecord } from "@/lib/api/customer-teams.api";
import type { CtvOption } from "@/lib/api/customers.api";
import {
  CUSTOMER_GROUP_LABEL,
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABEL,
} from "@/lib/crm/constants/org.constants";
import { useChannelGroups } from "@/lib/hooks/useChannelGroups";
import CustomerDocuments from "./CustomerDocuments";
import ChannelDetailPicker from "@/components/admin/shared/ChannelDetailPicker";
import { ChannelDetailValue, channelNeedsDetail } from "@/lib/crm/channel-detail";

const TYPE_OPTIONS: CustomerType[] = ["Doanh nghiệp", "Hộ kinh doanh", "Cá nhân"];
const GROUP_OPTIONS: CustomerGroup[] = ["Tự phát triển", "Tập hiện hữu", "PTM địa bàn"];

export interface CustomerFormValues {
  name: string;
  identityCode: string;
  type: CustomerType;
  customerGroup: CustomerGroup;
  customerCode: string;
  /** Mã hợp đồng gán từ OneBSS — mỗi khách 1 mã, dùng ghép Số hợp đồng ở Đơn hàng. */
  contractCode: string;
  status: string;
  teamId: string;
  amStaff: string;
  amCaringStaff: string;
  referredByCtvId: string;
  channelSourceId: string;
  salesChannel: string;
  territoryId: string;
  address: string;
  note: string;
  phone: string; // SĐT liên hệ
  contactName: string;
  contactEmail: string;
  contactTitle: string;
  billingName: string;
  billingPhone: string;
  billingEmail: string;
  representativeName: string;
  representativeTitle: string;
  representativeIdNumber: string;
  representativeIdIssuedAt: string;
  representativeIdIssuedPlace: string;
  documentType: DocumentType | "";
  identityIssuedAt: string;
  identityIssuedPlace: string;
  identityExpiry: string;
  dateOfBirth: string;
  paymentCode: string;
}

export const EMPTY_CUSTOMER_FORM: CustomerFormValues = {
  name: "",
  identityCode: "",
  type: TYPE_OPTIONS[0],
  customerGroup: GROUP_OPTIONS[0],
  customerCode: "",
  contractCode: "",
  status: "",
  teamId: "",
  amStaff: "",
  amCaringStaff: "",
  referredByCtvId: "",
  channelSourceId: "",
  salesChannel: "",
  territoryId: "",
  address: "",
  note: "",
  phone: "",
  contactName: "",
  contactEmail: "",
  contactTitle: "",
  billingName: "",
  billingPhone: "",
  billingEmail: "",
  representativeName: "",
  representativeTitle: "",
  representativeIdNumber: "",
  representativeIdIssuedAt: "",
  representativeIdIssuedPlace: "",
  documentType: "",
  identityIssuedAt: "",
  identityIssuedPlace: "",
  identityExpiry: "",
  dateOfBirth: "",
  paymentCode: "",
};

export function customerToFormValues(customer: CustomerRecord): CustomerFormValues {
  return {
    name: customer.name,
    identityCode: customer.identityCode || "",
    type: customer.type,
    customerGroup: customer.group,
    customerCode: customer.customerCode || "",
    contractCode: customer.contractCode || "",
    status: customer.status || "",
    teamId: customer.teamId || "",
    amStaff: customer.amStaff || "",
    amCaringStaff: customer.amCaringStaff || "",
    referredByCtvId: customer.referredByCtvId || "",
    channelSourceId: customer.channelSourceId || "",
    salesChannel: customer.salesChannel || "",
    territoryId: customer.territoryId || "",
    address: customer.address || "",
    note: customer.note || "",
    phone: customer.phone || "",
    contactName: customer.contactName || "",
    contactEmail: customer.contactEmail || "",
    contactTitle: customer.contactTitle || "",
    billingName: customer.billingName || "",
    billingPhone: customer.billingPhone || "",
    billingEmail: customer.billingEmail || "",
    representativeName: customer.representativeName || "",
    representativeTitle: customer.representativeTitle || "",
    representativeIdNumber: customer.representativeIdNumber || "",
    representativeIdIssuedAt: customer.representativeIdIssuedAt || "",
    representativeIdIssuedPlace: customer.representativeIdIssuedPlace || "",
    documentType: customer.documentType || "",
    identityIssuedAt: customer.identityIssuedAt || "",
    identityIssuedPlace: customer.identityIssuedPlace || "",
    identityExpiry: customer.identityExpiry || "",
    dateOfBirth: customer.dateOfBirth || "",
    paymentCode: customer.paymentCode || "",
  };
}

/**
 * So khớp kênh bán/chi tiết kênh/CTV của form với khách đang sửa, chỉ trả về các
 * trường đã THỰC SỰ thay đổi (kể cả đổi về rỗng) để gửi lên API. Nhờ vậy sửa các
 * trường khác (vd ghi chú) không bị bắt buộc điền lại chi tiết kênh của dữ liệu cũ
 * chưa có, và khi người dùng chủ động đổi/xoá kênh thì server vẫn chạy lại kiểm tra.
 */
export function buildChannelPatch(
  customer: CustomerRecord,
  values: CustomerFormValues
): { salesChannel?: string; channelSourceId?: string | null; referredByCtvId?: string | null } {
  const currentChannel = customer.salesChannel || "";
  const currentSourceId = customer.channelSourceId || "";
  const currentCtvId = customer.referredByCtvId || "";
  const changed =
    values.salesChannel !== currentChannel ||
    values.channelSourceId !== currentSourceId ||
    values.referredByCtvId !== currentCtvId;
  if (!changed) return {};
  return {
    salesChannel: values.salesChannel,
    channelSourceId: values.channelSourceId || null,
    referredByCtvId: values.referredByCtvId || null,
  };
}

/** Giữ CTV đang gắn với khách trong danh sách chọn dù CTV đó không còn hoạt động. */
export function ctvOptionsWithCurrent(options: CtvOption[], customer?: CustomerRecord | null): CtvOption[] {
  if (!customer?.referredByCtvId || options.some((o) => o.id === customer.referredByCtvId)) {
    return options;
  }
  return [
    {
      id: customer.referredByCtvId,
      code: customer.referredByCtvCode || "",
      name: customer.referredByCtvName || customer.referredByCtvId,
    },
    ...options,
  ];
}

interface CustomerFormProps {
  mode: "create" | "edit";
  initialValues?: CustomerFormValues;
  territories: TerritoryRecord[];
  teams: CustomerTeamRecord[];
  /** Tên nhân viên đang hoạt động để chọn AM bán hàng / AM CSKH. */
  staffNames: string[];
  ctvOptions: CtvOption[];
  /** AM / AM Bán chăm: AM bán hàng bị khoá (tạo = chính mình, sửa = giữ nguyên). */
  amStaffLocked?: boolean;
  /** Người không phải AM bán hàng của khách (khi sửa) không được đổi AM CSKH. */
  amCaringLocked?: boolean;
  submitting?: boolean;
  error?: string | null;
  onSubmit: (values: CustomerFormValues) => void | Promise<void>;
  onCancel: () => void;
  title?: string;
  /** Sửa khách (mode "edit") mới có id thật -> cho tải lên giấy tờ ngay trong form. */
  customerId?: string;
  /** Giấy tờ chỉ Admin được xóa, theo quyền route backend. */
  canDeleteDocuments?: boolean;
}

const inputClass =
  "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-vnpt focus:outline-none";
const labelClass = "mb-1 block text-xs font-semibold text-slate-600";

export default function CustomerForm({
  mode,
  initialValues,
  territories,
  teams,
  staffNames,
  ctvOptions,
  amStaffLocked,
  amCaringLocked,
  submitting,
  error,
  onSubmit,
  onCancel,
  title,
  customerId,
  canDeleteDocuments,
}: CustomerFormProps) {
  const [values, setValues] = useState<CustomerFormValues>(initialValues ?? EMPTY_CUSTOMER_FORM);
  const channelOptions = useChannelGroups();

  function set<K extends keyof CustomerFormValues>(key: K, value: CustomerFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  function withCurrent(names: string[], current: string): string[] {
    return current && !names.includes(current) ? [current, ...names] : names;
  }

  function copyContactToBilling() {
    setValues((prev) => ({
      ...prev,
      billingName: prev.contactName,
      billingPhone: prev.phone,
      billingEmail: prev.contactEmail,
    }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await onSubmit(values);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4 py-6 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl my-auto">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            {title || (mode === "create" ? "Thêm khách hàng" : "Sửa thông tin khách hàng")}
          </h3>
          <button
            onClick={onCancel}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Thông tin chung */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-400">
              Thông tin chung
            </h4>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label htmlFor="cf-name" className={labelClass}>
                  Tên khách hàng <span className="text-rose-500" aria-hidden="true">*</span>
                </label>
                <input
                  id="cf-name"
                  required
                  value={values.name}
                  onChange={(e) => set("name", e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="cf-customer-code" className={labelClass}>
                  Mã KH
                </label>
                <input
                  id="cf-customer-code"
                  value={values.customerCode}
                  onChange={(e) => set("customerCode", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-contract-code" className={labelClass}>
                  Mã hợp đồng
                </label>
                <input
                  id="cf-contract-code"
                  value={values.contractCode}
                  onChange={(e) => set("contractCode", e.target.value)}
                  placeholder="Mã từ OneBSS (nếu có)"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-identity-code" className={labelClass}>
                  MST / CCCD
                </label>
                <input
                  id="cf-identity-code"
                  value={values.identityCode}
                  onChange={(e) => set("identityCode", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-document-type" className={labelClass}>
                  Loại giấy tờ
                </label>
                <select
                  id="cf-document-type"
                  value={values.documentType}
                  onChange={(e) => set("documentType", e.target.value as CustomerFormValues["documentType"])}
                  className={inputClass}
                >
                  <option value="">— Chưa xác định —</option>
                  {DOCUMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {DOCUMENT_TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cf-date-of-birth" className={labelClass}>
                  Ngày sinh / Ngày thành lập
                </label>
                <input
                  id="cf-date-of-birth"
                  placeholder="VD: 15/03/1990"
                  value={values.dateOfBirth}
                  onChange={(e) => set("dateOfBirth", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-identity-issued-at" className={labelClass}>
                  Ngày cấp (MST/CCCD)
                </label>
                <input
                  id="cf-identity-issued-at"
                  placeholder="VD: 15/03/2021"
                  value={values.identityIssuedAt}
                  onChange={(e) => set("identityIssuedAt", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-identity-expiry" className={labelClass}>
                  Ngày hết hạn
                </label>
                <input
                  id="cf-identity-expiry"
                  placeholder="VD: 15/03/2031"
                  value={values.identityExpiry}
                  onChange={(e) => set("identityExpiry", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-identity-issued-place" className={labelClass}>
                  Nơi cấp
                </label>
                <input
                  id="cf-identity-issued-place"
                  value={values.identityIssuedPlace}
                  onChange={(e) => set("identityIssuedPlace", e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="cf-type" className={labelClass}>
                  Loại khách hàng
                </label>
                <select
                  id="cf-type"
                  value={values.type}
                  onChange={(e) => set("type", e.target.value as CustomerType)}
                  className={inputClass}
                >
                  {TYPE_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cf-group" className={labelClass}>
                  Loại khách <span className="text-rose-500" aria-hidden="true">*</span>
                </label>
                <select
                  id="cf-group"
                  value={values.customerGroup}
                  onChange={(e) => set("customerGroup", e.target.value as CustomerGroup)}
                  className={inputClass}
                >
                  {GROUP_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {CUSTOMER_GROUP_LABEL[g]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cf-status" className={labelClass}>
                  Trạng thái
                </label>
                <input
                  id="cf-status"
                  value={values.status}
                  onChange={(e) => set("status", e.target.value)}
                  placeholder="Hoạt động bình thường"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-team" className={labelClass}>
                  Team
                </label>
                <select
                  id="cf-team"
                  value={values.teamId}
                  onChange={(e) => set("teamId", e.target.value)}
                  className={inputClass}
                >
                  <option value="">— Không thuộc team —</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                {teams.length === 0 && (
                  <p className="mt-1 text-[11px] text-amber-600">
                    Chưa có Team — bấm &quot;Quản lý Team&quot; ở trang Khách hàng để tạo.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="cf-am-staff" className={labelClass}>
                  AM bán hàng{" "}
                  {!amStaffLocked && mode === "create" && (
                    <span className="text-rose-500" aria-hidden="true">*</span>
                  )}
                </label>
                <select
                  id="cf-am-staff"
                  value={values.amStaff}
                  required={!amStaffLocked && mode === "create"}
                  disabled={amStaffLocked}
                  onChange={(e) => set("amStaff", e.target.value)}
                  className={`${inputClass} disabled:bg-slate-50 disabled:text-slate-500`}
                >
                  <option value="">— Chọn AM bán hàng —</option>
                  {withCurrent(staffNames, values.amStaff).map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cf-am-caring" className={labelClass}>
                  AM CSKH (chăm sóc)
                </label>
                <select
                  id="cf-am-caring"
                  value={values.amCaringStaff}
                  disabled={amCaringLocked}
                  onChange={(e) => set("amCaringStaff", e.target.value)}
                  className={`${inputClass} disabled:bg-slate-50 disabled:text-slate-500`}
                >
                  <option value="">
                    {mode === "create" ? "— Mặc định theo AM bán hàng —" : "— Chưa phân công —"}
                  </option>
                  {withCurrent(staffNames, values.amCaringStaff).map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cf-sales-channel" className={labelClass}>
                  Kênh bán
                </label>
                <select
                  id="cf-sales-channel"
                  value={values.salesChannel}
                  onChange={(e) =>
                    setValues((prev) => ({
                      ...prev,
                      salesChannel: e.target.value,
                      channelSourceId: "",
                      referredByCtvId: "",
                    }))
                  }
                  className={inputClass}
                >
                  <option value="">— Chưa xác định —</option>
                  {channelOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cf-territory" className={labelClass}>
                  Phường / địa bàn
                </label>
                <select
                  id="cf-territory"
                  value={values.territoryId}
                  onChange={(e) => set("territoryId", e.target.value)}
                  className={inputClass}
                >
                  <option value="">— Chưa gán —</option>
                  {territories.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.wardName}
                    </option>
                  ))}
                </select>
              </div>

              {channelNeedsDetail(values.salesChannel) && (
                <div className="col-span-2">
                  <ChannelDetailPicker
                    channel={values.salesChannel}
                    value={{
                      channelSourceId: values.channelSourceId,
                      referredByCtvId: values.referredByCtvId,
                    }}
                    onChange={(detail: ChannelDetailValue) =>
                      setValues((prev) => ({
                        ...prev,
                        channelSourceId: detail.channelSourceId,
                        referredByCtvId: detail.referredByCtvId,
                      }))
                    }
                  />
                </div>
              )}

              <div className="col-span-2">
                <label htmlFor="cf-address" className={labelClass}>
                  Địa chỉ
                </label>
                <input
                  id="cf-address"
                  value={values.address}
                  onChange={(e) => set("address", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="col-span-2">
                <label htmlFor="cf-note" className={labelClass}>
                  Ghi chú
                </label>
                <textarea
                  id="cf-note"
                  value={values.note}
                  onChange={(e) => set("note", e.target.value)}
                  rows={2}
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Thông tin liên hệ */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-400">
              Thông tin liên hệ
            </h4>
            <div className="grid grid-cols-4 gap-3">
              <div>
                <label htmlFor="cf-contact-name" className={labelClass}>
                  Họ tên
                </label>
                <input
                  id="cf-contact-name"
                  value={values.contactName}
                  onChange={(e) => set("contactName", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-contact-title" className={labelClass}>
                  Chức vụ
                </label>
                <input
                  id="cf-contact-title"
                  value={values.contactTitle}
                  onChange={(e) => set("contactTitle", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-contact-phone" className={labelClass}>
                  Số điện thoại
                </label>
                <input
                  id="cf-contact-phone"
                  value={values.phone}
                  onChange={(e) => set("phone", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-contact-email" className={labelClass}>
                  Email
                </label>
                <input
                  id="cf-contact-email"
                  type="email"
                  value={values.contactEmail}
                  onChange={(e) => set("contactEmail", e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Thông tin thanh toán */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-400">
                Thông tin thanh toán
              </h4>
              <button
                type="button"
                onClick={copyContactToBilling}
                className="text-[11px] font-semibold text-vnpt hover:underline"
              >
                Giống thông tin liên hệ
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="cf-billing-name" className={labelClass}>
                  Họ tên
                </label>
                <input
                  id="cf-billing-name"
                  value={values.billingName}
                  onChange={(e) => set("billingName", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-billing-phone" className={labelClass}>
                  Số điện thoại
                </label>
                <input
                  id="cf-billing-phone"
                  value={values.billingPhone}
                  onChange={(e) => set("billingPhone", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-billing-email" className={labelClass}>
                  Email
                </label>
                <input
                  id="cf-billing-email"
                  type="email"
                  value={values.billingEmail}
                  onChange={(e) => set("billingEmail", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-payment-code" className={labelClass}>
                  Mã TT (mã thanh toán)
                </label>
                <input
                  id="cf-payment-code"
                  value={values.paymentCode}
                  onChange={(e) => set("paymentCode", e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Người đại diện pháp luật — không bắt buộc, chỉ dùng để tự động điền mẫu hợp đồng */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-400">
              Người đại diện pháp luật (để điền hợp đồng, không bắt buộc)
            </h4>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="cf-rep-name" className={labelClass}>
                  Họ tên người đại diện
                </label>
                <input
                  id="cf-rep-name"
                  value={values.representativeName}
                  onChange={(e) => set("representativeName", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-rep-title" className={labelClass}>
                  Chức vụ
                </label>
                <input
                  id="cf-rep-title"
                  value={values.representativeTitle}
                  onChange={(e) => set("representativeTitle", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-rep-id-number" className={labelClass}>
                  Số CCCD/Hộ chiếu
                </label>
                <input
                  id="cf-rep-id-number"
                  value={values.representativeIdNumber}
                  onChange={(e) => set("representativeIdNumber", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cf-rep-id-issued-at" className={labelClass}>
                  Ngày cấp
                </label>
                <input
                  id="cf-rep-id-issued-at"
                  placeholder="VD: 15/03/2021"
                  value={values.representativeIdIssuedAt}
                  onChange={(e) => set("representativeIdIssuedAt", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="col-span-2">
                <label htmlFor="cf-rep-id-issued-place" className={labelClass}>
                  Nơi cấp
                </label>
                <input
                  id="cf-rep-id-issued-place"
                  value={values.representativeIdIssuedPlace}
                  onChange={(e) => set("representativeIdIssuedPlace", e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Giấy tờ đính kèm — chỉ hiện khi đã có customerId thật (sửa khách),
              vì tạo khách mới chưa có id để gắn file lên. */}
          {customerId && (
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-400">
                Giấy tờ đính kèm
              </h4>
              <CustomerDocuments customerId={customerId} canDelete={canDeleteDocuments} />
            </div>
          )}

          {error && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-label rounded-xl bg-vnpt px-3.5 py-2 text-white hover:bg-vnpt-dark disabled:opacity-60"
            >
              {submitting ? "Đang lưu..." : mode === "create" ? "Thêm khách hàng" : "Lưu thay đổi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
