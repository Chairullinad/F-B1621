"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Edit3, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { InventoryCategoryScope } from "@/lib/types/database";
import {
  deleteCentralCategoryAction,
  upsertCentralCategoryAction,
} from "@/server/central-warehouse";
import {
  createInventoryCategoryAction,
  deleteInventoryCategoryAction,
  updateInventoryCategoryAction,
} from "@/server/inventory";

interface CategoryModalItem {
  id: string;
  name: string;
}

interface InventoryCategoryModalProps {
  open: boolean;
  onClose: () => void;
  scope: InventoryCategoryScope;
  outletId?: string | null;
  centralMode?: boolean;
  title: string;
  subtitle: string;
  categories: ReadonlyArray<CategoryModalItem>;
  onCreated?: (categoryName: string) => void;
}

export function InventoryCategoryModal({
  open,
  onClose,
  scope,
  outletId,
  centralMode = false,
  title,
  subtitle,
  categories,
  onCreated,
}: InventoryCategoryModalProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [newName, setNewName] = React.useState("");
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editValue, setEditValue] = React.useState("");
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(
    null
  );

  React.useEffect(() => {
    if (!open) {
      setNewName("");
      setEditingId(null);
      setEditValue("");
      setConfirmDeleteId(null);
    }
  }, [open]);

  if (!open) return null;

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const clean = newName.trim();
    if (clean.length < 2) {
      toast.error("Nama kategori minimal 2 karakter.");
      return;
    }
    startTransition(async () => {
      const res = centralMode
        ? await upsertCentralCategoryAction({
            name: clean,
            sortOrder: categories.length + 1,
          })
        : await createInventoryCategoryAction({
            scope,
            name: clean,
            outletId: outletId ?? undefined,
          });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setNewName("");
      onCreated?.(clean);
      router.refresh();
    });
  }

  function handleSaveRename(id: string) {
    const clean = editValue.trim();
    if (clean.length < 2) {
      toast.error("Nama kategori minimal 2 karakter.");
      return;
    }
    startTransition(async () => {
      const res = centralMode
        ? await upsertCentralCategoryAction({
            id,
            name: clean,
            sortOrder: categories.findIndex((c) => c.id === id) + 1 || 0,
          })
        : await updateInventoryCategoryAction({
            id,
            name: clean,
            outletId: outletId ?? undefined,
          });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setEditingId(null);
      router.refresh();
    });
  }

  function handleDelete(id: string) {
    startTransition(async () => {
      const res = centralMode
        ? await deleteCentralCategoryAction(id)
        : await deleteInventoryCategoryAction({
            id,
            outletId: outletId ?? undefined,
          });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setConfirmDeleteId(null);
      router.refresh();
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {title}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal kategori"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleAdd} className="flex items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nama kategori baru..."
            disabled={isPending}
            className="min-h-11 flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[#1E88E5] focus:outline-none"
          />
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#1E88E5] px-4 text-sm font-bold text-white hover:bg-[#1976D2] disabled:opacity-60 cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah</span>
          </button>
        </form>

        <div className="max-h-72 divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
          {categories.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-400">
              Belum ada kategori. Tambahkan kategori baru di atas.
            </div>
          ) : (
            categories.map((cat) => {
              const isFallback = cat.id.startsWith("fallback-");
              if (editingId === cat.id) {
                return (
                  <div
                    key={cat.id}
                    className="flex items-center gap-2 bg-sky-50/50 dark:bg-sky-950/20 px-3 py-2"
                  >
                    <input
                      type="text"
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      className="min-h-9 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleSaveRename(cat.id)}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Simpan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="min-h-9 px-2 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {cat.name}
                  </span>
                  {isFallback ? (
                    <span className="text-[11px] text-slate-400">
                      Bawaan (klik +Tambah untuk simpan ke DB)
                    </span>
                  ) : (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          setEditingId(cat.id);
                          setEditValue(cat.name);
                          setConfirmDeleteId(null);
                        }}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                      {confirmDeleteId === cat.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleDelete(cat.id)}
                            className="min-h-9 rounded-lg bg-rose-600 px-2.5 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
                          >
                            Ya, Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-9 px-1.5 text-xs text-slate-500 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => setConfirmDeleteId(cat.id)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
