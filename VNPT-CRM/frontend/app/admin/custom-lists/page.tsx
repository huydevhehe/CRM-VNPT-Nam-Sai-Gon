"use client";

import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet, ListPlus, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  addCustomListItem,
  createCustomList,
  deleteCustomList,
  deleteCustomListItem,
  getCustomLists,
  importCustomListExcel,
  renameCustomList,
  updateCustomListItem,
  type CustomList,
  type ImportCustomListResult,
} from "@/lib/api/custom-lists.api";

/** Gợi ý nhanh cho ô "Loại hình/đối tượng" — vẫn gõ tay tự do được, không bắt buộc. */
const CATEGORY_NOTE_SUGGESTIONS = ["Doanh nghiệp", "Cá nhân"];

function computeVatAmounts(price: number | null, vatPercent: number | null) {
  if (price === null || vatPercent === null) return null;
  const taxAmount = Math.round((price * vatPercent) / 100);
  return { taxAmount, priceWithVat: price + taxAmount };
}

/**
 * Danh mục đúng tên này còn được QuoteModal.tsx dùng riêng làm "chọn nhanh
 * gói dịch vụ" khi lập Báo giá (ngoài việc dùng chung ở Đơn hàng như mọi
 * danh mục khác).
 */
const WIRED_LIST_NAME = "Gói dịch vụ Internet/Fiber";
const WIRED_LIST_USAGE = "Báo giá";

/**
 * Danh mục đúng tên này được trang Đơn hàng dùng riêng làm nút nhanh "+ Phí
 * lắp đặt/Cài đặt" (thêm 1 dòng thiết bị, ngoài việc dùng chung ở dòng dịch
 * vụ như mọi danh mục khác).
 */
const INSTALL_FEE_LIST_NAME = "Phí lắp đặt / Cài đặt";
const INSTALL_FEE_LIST_USAGE = "Nút nhanh Phí lắp đặt (Đơn hàng)";

/** Mọi danh mục (bất kể tên) đều chọn được ở dòng dịch vụ khi tạo Đơn hàng. */
const GENERIC_USAGE = "Dòng dịch vụ trong Đơn hàng";

function listUsageLabel(name: string): string {
  const extra = name === WIRED_LIST_NAME ? WIRED_LIST_USAGE : name === INSTALL_FEE_LIST_NAME ? INSTALL_FEE_LIST_USAGE : null;
  return extra ? `${GENERIC_USAGE}, ${extra}` : GENERIC_USAGE;
}

export default function CustomListsPage() {
  const [lists, setLists] = useState<CustomList[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newListName, setNewListName] = useState("");
  const [newItemValue, setNewItemValue] = useState("");
  const [newItemPrice, setNewItemPrice] = useState("");
  const [newItemUnit, setNewItemUnit] = useState("");
  const [newItemDiscount, setNewItemDiscount] = useState("");
  const [newItemVat, setNewItemVat] = useState("");
  const [newItemCategoryNote, setNewItemCategoryNote] = useState("");
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [editingListName, setEditingListName] = useState("");
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingItemValue, setEditingItemValue] = useState("");
  const [editingItemPrice, setEditingItemPrice] = useState("");
  const [editingItemUnit, setEditingItemUnit] = useState("");
  const [editingItemDiscount, setEditingItemDiscount] = useState("");
  const [editingItemVat, setEditingItemVat] = useState("");
  const [editingItemCategoryNote, setEditingItemCategoryNote] = useState("");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportCustomListResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function reload() {
    setLoading(true);
    getCustomLists()
      .then((data) => {
        setLists(data);
        setSelectedId((prev) => prev ?? data[0]?.id ?? null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Không tải được danh mục"))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

  const selected = lists.find((l) => l.id === selectedId) ?? null;

  async function handleCreateList(e: React.FormEvent) {
    e.preventDefault();
    if (!newListName.trim()) return;
    setError(null);
    try {
      const created = await createCustomList(newListName.trim());
      setNewListName("");
      setLists((prev) => [...prev, created]);
      setSelectedId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được danh mục");
    }
  }

  async function handleRenameList(id: string) {
    if (!editingListName.trim()) return;
    setError(null);
    try {
      const updated = await renameCustomList(id, editingListName.trim());
      setLists((prev) => prev.map((l) => (l.id === id ? { ...l, name: updated.name } : l)));
      setEditingListId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không đổi được tên danh mục");
    }
  }

  async function handleDeleteList(id: string, name: string) {
    if (!window.confirm(`Xóa danh mục "${name}" và toàn bộ giá trị bên trong?`)) return;
    setError(null);
    try {
      await deleteCustomList(id);
      setLists((prev) => prev.filter((l) => l.id !== id));
      setSelectedId((prev) => (prev === id ? null : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xóa được danh mục");
    }
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !newItemValue.trim()) return;
    setError(null);
    try {
      const price = newItemPrice.trim() ? Number(newItemPrice) : undefined;
      const item = await addCustomListItem(selected.id, newItemValue.trim(), price, {
        unit: newItemUnit.trim() || undefined,
        discountPercent: newItemDiscount.trim() ? Number(newItemDiscount) : undefined,
        vatPercent: newItemVat.trim() ? Number(newItemVat) : undefined,
        categoryNote: newItemCategoryNote.trim() || undefined,
      });
      setNewItemValue("");
      setNewItemPrice("");
      setNewItemUnit("");
      setNewItemDiscount("");
      setNewItemVat("");
      setNewItemCategoryNote("");
      setLists((prev) =>
        prev.map((l) => (l.id === selected.id ? { ...l, items: [...l.items, item] } : l))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thêm được giá trị");
    }
  }

  async function handleRenameItem(itemId: string) {
    if (!selected || !editingItemValue.trim()) return;
    setError(null);
    try {
      const price = editingItemPrice.trim() ? Number(editingItemPrice) : null;
      const updated = await updateCustomListItem(itemId, {
        value: editingItemValue.trim(),
        price,
        unit: editingItemUnit.trim() || null,
        discountPercent: editingItemDiscount.trim() ? Number(editingItemDiscount) : null,
        vatPercent: editingItemVat.trim() ? Number(editingItemVat) : null,
        categoryNote: editingItemCategoryNote.trim() || null,
      });
      setLists((prev) =>
        prev.map((l) =>
          l.id === selected.id
            ? { ...l, items: l.items.map((i) => (i.id === itemId ? updated : i)) }
            : l
        )
      );
      setEditingItemId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không sửa được giá trị");
    }
  }

  async function handleToggleItemActive(itemId: string, active: boolean) {
    if (!selected) return;
    setError(null);
    try {
      const updated = await updateCustomListItem(itemId, { active });
      setLists((prev) =>
        prev.map((l) =>
          l.id === selected.id
            ? { ...l, items: l.items.map((i) => (i.id === itemId ? updated : i)) }
            : l
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không cập nhật được trạng thái");
    }
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    setError(null);
    setImportResult(null);
    try {
      const result = await importCustomListExcel(file);
      setImportResult(result);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import thất bại");
    } finally {
      setImporting(false);
    }
  }

  async function handleDeleteItem(itemId: string, value: string) {
    if (!selected) return;
    if (!window.confirm(`Xóa giá trị "${value}"?`)) return;
    setError(null);
    try {
      await deleteCustomListItem(itemId);
      setLists((prev) =>
        prev.map((l) =>
          l.id === selected.id ? { ...l, items: l.items.filter((i) => i.id !== itemId) } : l
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xóa được giá trị");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Sản phẩm / Dịch vụ</h1>
          <p className="mt-1 text-sm text-slate-500">
            Nơi Admin tự thêm/sửa các danh sách lựa chọn dùng ở nơi khác trong hệ thống — không cần
            dev sửa code. Mọi danh mục ở đây đều hiện ra để chọn nhanh ở dòng dịch vụ khi tạo{" "}
            <span className="font-semibold text-slate-700">Đơn hàng</span> (chọn 1 gói sẽ tự điền tên
            dịch vụ, gói cước và đơn giá, vẫn sửa tay được sau đó). Riêng danh mục{" "}
            <span className="font-semibold text-slate-700">&quot;{WIRED_LIST_NAME}&quot;</span> còn
            dùng thêm ở <span className="font-semibold text-slate-700">{WIRED_LIST_USAGE}</span>, và
            danh mục <span className="font-semibold text-slate-700">&quot;{INSTALL_FEE_LIST_NAME}&quot;</span>{" "}
            còn dùng thêm cho nút nhanh ở Đơn hàng. Thêm gói mới hoặc sửa giá ở đây là áp dụng ngay,
            không cần chờ dev.
          </p>
        </div>
        <div className="shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={handleImportFile}
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-lg border border-vnpt bg-white px-3 py-1.5 text-xs font-bold text-vnpt hover:bg-sky-50 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {importing ? "Đang nhập..." : "Nhập từ Excel"}
          </button>
          <p className="mt-1 max-w-[220px] text-right text-[11px] text-slate-400">
            Cột: Loại hình, Đối tượng, Gói, Đơn giá, Thuế VAT. Loại hình tự tạo danh mục mới, Gói
            trùng tên thì cập nhật giá.
          </p>
        </div>
      </div>

      {importResult && (
        <div className="space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <div className="flex items-center justify-between">
            <span>
              Đã nhập xong: tạo mới {importResult.listsCreated} danh mục, {importResult.itemsCreated}{" "}
              gói mới, cập nhật {importResult.itemsUpdated} gói đã có.
            </span>
            <button onClick={() => setImportResult(null)} aria-label="Đóng">
              <X className="h-4 w-4" />
            </button>
          </div>
          {importResult.errors.length > 0 && (
            <ul className="max-h-32 list-inside list-disc overflow-y-auto text-xs text-amber-700">
              {importResult.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <span>{error}</span>
          <button onClick={() => setError(null)} aria-label="Đóng">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-400">Đang tải...</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[280px_1fr]">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              Danh mục
            </h2>
            <ul className="space-y-1">
              {lists.map((l) => (
                <li key={l.id}>
                  {editingListId === l.id ? (
                    <div className="flex items-center gap-1">
                      <input
                        autoFocus
                        value={editingListName}
                        onChange={(e) => setEditingListName(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-2 py-1 text-sm focus:border-vnpt focus:outline-none"
                      />
                      <button
                        onClick={() => handleRenameList(l.id)}
                        className="shrink-0 rounded-lg bg-vnpt px-2 py-1 text-xs font-bold text-white"
                      >
                        Lưu
                      </button>
                    </div>
                  ) : (
                    <div
                      className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm ${
                        l.id === selectedId ? "bg-sky-50 font-semibold text-vnpt" : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <button
                        data-testid={`custom-list-item-${l.id}`}
                        onClick={() => setSelectedId(l.id)}
                        className="flex-1 text-left"
                      >
                        <div>
                          {l.name} <span className="text-xs text-slate-400">({l.items.length})</span>
                        </div>
                        <span className="mt-0.5 inline-block rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Đang dùng tại: {listUsageLabel(l.name)}
                        </span>
                      </button>
                      <div className="flex items-center gap-0.5">
                        <button
                          aria-label="Đổi tên"
                          onClick={() => {
                            setEditingListId(l.id);
                            setEditingListName(l.name);
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          aria-label="Xóa danh mục"
                          onClick={() => handleDeleteList(l.id, l.name)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>

            <form onSubmit={handleCreateList} className="mt-3 flex gap-1.5 border-t pt-3">
              <input
                data-testid="new-list-name"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="Tên danh mục mới..."
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:border-vnpt focus:outline-none"
              />
              <button
                type="submit"
                data-testid="create-list-submit"
                className="flex shrink-0 items-center gap-1 rounded-lg bg-vnpt px-2.5 py-1.5 text-xs font-bold text-white hover:bg-vnpt-dark"
              >
                <ListPlus className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            {!selected ? (
              <p className="text-sm text-slate-400">Chọn hoặc tạo 1 danh mục ở bên trái.</p>
            ) : (
              <>
                <h2 className="mb-3 text-sm font-bold text-slate-900">
                  Giá trị trong &quot;{selected.name}&quot;
                </h2>
                <ul className="space-y-1.5">
                  {selected.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2"
                    >
                      {editingItemId === item.id ? (
                        <div className="w-full space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              autoFocus
                              value={editingItemValue}
                              onChange={(e) => setEditingItemValue(e.target.value)}
                              placeholder="Tên"
                              className="w-full rounded-lg border border-slate-200 px-2 py-1 text-sm focus:border-vnpt focus:outline-none"
                            />
                            <input
                              type="number"
                              min={0}
                              value={editingItemPrice}
                              onChange={(e) => setEditingItemPrice(e.target.value)}
                              placeholder="Đơn giá"
                              className="w-28 shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-sm focus:border-vnpt focus:outline-none"
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              value={editingItemUnit}
                              onChange={(e) => setEditingItemUnit(e.target.value)}
                              placeholder="Đơn vị tính"
                              className="w-28 shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-xs focus:border-vnpt focus:outline-none"
                            />
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={editingItemDiscount}
                              onChange={(e) => setEditingItemDiscount(e.target.value)}
                              placeholder="Chiết khấu %"
                              className="w-24 shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-xs focus:border-vnpt focus:outline-none"
                            />
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={editingItemVat}
                              onChange={(e) => setEditingItemVat(e.target.value)}
                              placeholder="VAT %"
                              className="w-20 shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-xs focus:border-vnpt focus:outline-none"
                            />
                            <input
                              list="category-note-suggestions"
                              value={editingItemCategoryNote}
                              onChange={(e) => setEditingItemCategoryNote(e.target.value)}
                              placeholder="Loại hình/đối tượng"
                              className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs focus:border-vnpt focus:outline-none"
                            />
                            <button
                              onClick={() => handleRenameItem(item.id)}
                              className="shrink-0 rounded-lg bg-vnpt px-2 py-1 text-xs font-bold text-white"
                            >
                              Lưu
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <span className={`text-sm ${item.active ? "text-slate-800" : "text-slate-400 line-through"}`}>
                            {item.value}
                            {item.price !== null && (
                              <span className="ml-2 text-xs font-medium text-slate-400">
                                {item.price.toLocaleString("vi-VN")} ₫
                              </span>
                            )}
                            {item.unit && (
                              <span className="ml-2 text-xs text-slate-400">{item.unit}</span>
                            )}
                            {item.discountPercent !== null && (
                              <span className="ml-2 text-xs text-slate-400">CK {item.discountPercent}%</span>
                            )}
                            {item.vatPercent !== null && (
                              <span className="ml-2 text-xs text-slate-400">VAT {item.vatPercent}%</span>
                            )}
                            {(() => {
                              const amounts = computeVatAmounts(item.price, item.vatPercent);
                              if (!amounts) return null;
                              return (
                                <span className="ml-2 text-xs font-medium text-emerald-600">
                                  Đã gồm thuế: {amounts.priceWithVat.toLocaleString("vi-VN")} ₫
                                </span>
                              );
                            })()}
                            {item.categoryNote && (
                              <span className="ml-2 text-xs italic text-slate-400">{item.categoryNote}</span>
                            )}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleToggleItemActive(item.id, !item.active)}
                              className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                            >
                              {item.active ? "Ẩn" : "Hiện"}
                            </button>
                            <button
                              aria-label="Đổi tên giá trị"
                              onClick={() => {
                                setEditingItemId(item.id);
                                setEditingItemValue(item.value);
                                setEditingItemPrice(item.price !== null ? String(item.price) : "");
                                setEditingItemUnit(item.unit ?? "");
                                setEditingItemDiscount(
                                  item.discountPercent !== null ? String(item.discountPercent) : ""
                                );
                                setEditingItemVat(item.vatPercent !== null ? String(item.vatPercent) : "");
                                setEditingItemCategoryNote(item.categoryNote ?? "");
                              }}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              aria-label="Xóa giá trị"
                              onClick={() => handleDeleteItem(item.id, item.value)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  ))}
                  {selected.items.length === 0 && (
                    <p className="py-4 text-center text-sm text-slate-400">Chưa có giá trị nào.</p>
                  )}
                </ul>

                <form onSubmit={handleAddItem} className="mt-3 space-y-1.5 border-t pt-3">
                  <div className="flex gap-1.5">
                    <input
                      data-testid="new-item-value"
                      value={newItemValue}
                      onChange={(e) => setNewItemValue(e.target.value)}
                      placeholder="Thêm giá trị mới..."
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:border-vnpt focus:outline-none"
                    />
                    <input
                      type="number"
                      min={0}
                      data-testid="new-item-price"
                      value={newItemPrice}
                      onChange={(e) => setNewItemPrice(e.target.value)}
                      placeholder="Đơn giá (tùy chọn)"
                      className="w-36 shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:border-vnpt focus:outline-none"
                    />
                    <button
                      type="submit"
                      data-testid="add-item-submit"
                      className="flex shrink-0 items-center gap-1 rounded-lg bg-vnpt px-2.5 py-1.5 text-xs font-bold text-white hover:bg-vnpt-dark"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      data-testid="new-item-unit"
                      value={newItemUnit}
                      onChange={(e) => setNewItemUnit(e.target.value)}
                      placeholder="Đơn vị tính (tùy chọn)"
                      className="w-36 shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-vnpt focus:outline-none"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      data-testid="new-item-discount"
                      value={newItemDiscount}
                      onChange={(e) => setNewItemDiscount(e.target.value)}
                      placeholder="Chiết khấu % (tùy chọn)"
                      className="w-32 shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-vnpt focus:outline-none"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      data-testid="new-item-vat"
                      value={newItemVat}
                      onChange={(e) => setNewItemVat(e.target.value)}
                      placeholder="VAT % (tùy chọn)"
                      className="w-28 shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-vnpt focus:outline-none"
                    />
                    <input
                      list="category-note-suggestions"
                      data-testid="new-item-category-note"
                      value={newItemCategoryNote}
                      onChange={(e) => setNewItemCategoryNote(e.target.value)}
                      placeholder="Loại hình/đối tượng (tùy chọn)"
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-vnpt focus:outline-none"
                    />
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      <datalist id="category-note-suggestions">
        {CATEGORY_NOTE_SUGGESTIONS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}
