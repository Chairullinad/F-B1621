"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Edit3, FolderCog, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { TablePagination } from "@/components/shared/table-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTimeWIB } from "@/lib/datetime";
import {
  deleteCentralCategoryAction,
  upsertCentralCategoryAction,
  type CentralCategoryMasterData,
} from "@/server/central-warehouse";
import { CentralSchemaAlert } from "./central-schema-alert";

export function CentralCategoryManager({
  initialData,
}: {
  initialData: CentralCategoryMasterData;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [search, setSearch] = React.useState("");
  const [pageSize, setPageSize] = React.useState(5);
  const [currentPage, setCurrentPage] = React.useState(1);

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [sortOrder, setSortOrder] = React.useState("0");

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return initialData.categories;
    return initialData.categories.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.description ?? "").toLowerCase().includes(q)
    );
  }, [initialData.categories, search]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  const paginated = React.useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  if (!initialData.schemaReady) {
    return <CentralSchemaAlert message={initialData.schemaMessage} />;
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setDescription("");
    setSortOrder(String(initialData.categories.length + 1));
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertCentralCategoryAction({
        id: editingId ?? undefined,
        name,
        description: description.trim() || undefined,
        sortOrder: Number(sortOrder || 0),
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      resetForm();
      router.refresh();
    });
  }

  function handleDelete(id: string) {
    startTransition(async () => {
      const res = await deleteCentralCategoryAction(id);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
          Master Kategori Barang (Gudang Umum)
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Kelola master kategori tersendiri untuk seluruh barang &amp; supplier di Gudang Umum (Pusat).
        </p>
      </div>

      {/* Form Tambah / Edit Kategori */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
            <FolderCog className="h-4 w-4 text-[#0284C7]" />
            <span>
              {editingId ? "Edit Kategori Gudang Umum" : "Tambah Kategori Baru"}
            </span>
          </h2>
          {editingId && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={resetForm}
              className="min-h-9 gap-1 text-xs"
            >
              <X className="h-3.5 w-3.5" />
              Batal Edit
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-4">
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Nama Kategori *
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Frozen Food / Kopi & Susu"
              className="mt-1 min-h-11"
              required
            />
          </div>
          <div className="sm:col-span-5">
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Deskripsi / Keterangan (Opsional)
            </label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Catatan kategori..."
              className="mt-1 min-h-11"
            />
          </div>
          <div className="sm:col-span-1">
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Urutan
            </label>
            <Input
              type="number"
              min={0}
              max={999}
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="mt-1 min-h-11"
            />
          </div>
          <div className="sm:col-span-2 flex items-end">
            <Button
              type="submit"
              disabled={isPending}
              className="min-h-11 w-full gap-1.5 bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold"
            >
              <Plus className="h-4 w-4" />
              {editingId ? "Simpan" : "Tambah"}
            </Button>
          </div>
        </div>
      </form>

      {/* Tabel Kategori */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Daftar Master Kategori ({filtered.length})
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kategori..."
              className="pl-9 min-h-11"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                <th className="px-3 py-3">Urutan</th>
                <th className="px-3 py-3">Nama Kategori</th>
                <th className="px-3 py-3">Deskripsi</th>
                <th className="px-3 py-3 text-right">Barang</th>
                <th className="px-3 py-3 text-right">Supplier</th>
                <th className="px-3 py-3">Diinput Oleh</th>
                <th className="px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Belum ada kategori yang sesuai pencarian.
                  </td>
                </tr>
              ) : (
                paginated.map((cat) => (
                  <tr
                    key={cat.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-3 py-3 font-mono text-xs text-slate-500">
                      #{cat.sort_order}
                    </td>
                    <td className="px-3 py-3 font-bold text-slate-900 dark:text-slate-100">
                      {cat.name}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500">
                      {cat.description || "-"}
                    </td>
                    <td className="px-3 py-3 text-right font-bold">
                      {cat.ingredientCount}
                    </td>
                    <td className="px-3 py-3 text-right font-bold">
                      {cat.supplierCount}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500">
                      <div>{cat.created_by_name ?? "Sistem"}</div>
                      <div className="text-[11px] text-slate-400">
                        {formatDateTimeWIB(cat.created_at)}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingId(cat.id);
                            setName(cat.name);
                            setDescription(cat.description ?? "");
                            setSortOrder(String(cat.sort_order ?? 0));
                          }}
                          className="min-h-10 gap-1 text-xs font-bold"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={isPending}
                          onClick={() => handleDelete(cat.id)}
                          className="min-h-10 px-2.5 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={filtered.length}
          pageSize={pageSize}
          onPageSizeChange={setPageSize}
          currentPage={currentPage}
          onPageChange={setCurrentPage}
          itemLabel="kategori"
        />
      </div>
    </div>
  );
}
