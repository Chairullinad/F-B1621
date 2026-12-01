"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Utensils, Volume2, VolumeX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  isOperationalOrderRealtimeEvent,
  useDebouncedOrdersRealtime,
} from "@/hooks/use-debounced-orders-realtime";
import { playToneSequence } from "@/lib/audio";
import { formatTimeWIB } from "@/lib/datetime";
import { splitKitchenBatchItems } from "@/lib/order-display";
import {
  markOrderServedAction,
  type WaiterWorkspaceData,
} from "@/server/kitchen-waiter";

function playWaiterChime() {
  playToneSequence(
    [
      { freq: 659.25, delaySec: 0, durationSec: 0.2 },
      { freq: 987.77, delaySec: 0.14, durationSec: 0.38 },
    ],
    { type: "sine", gain: 0.2 }
  );
}

export function WaiterBoard({
  initialData,
}: {
  initialData: WaiterWorkspaceData;
}) {
  const router = useRouter();
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(
    null
  );
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const prevReadyIdsRef = useRef<Set<string>>(
    new Set(initialData.readyTickets.map((t) => t.id))
  );

  // Bunyi notifikasi ketika ada pesanan READY baru dari dapur
  useEffect(() => {
    const currentReady = new Set(initialData.readyTickets.map((t) => t.id));
    let hasNewReady = false;
    for (const id of currentReady) {
      if (!prevReadyIdsRef.current.has(id)) {
        hasNewReady = true;
      }
    }
    if (soundEnabled && hasNewReady) {
      playWaiterChime();
    }
    prevReadyIdsRef.current = currentReady;
  }, [initialData.readyTickets, soundEnabled]);

  // Langganan Supabase Realtime untuk tabel orders (ter-debounce & abaikan order pending/expired)
  useDebouncedOrdersRealtime({
    channelName: `waiter-orders-${initialData.staff.outletId}`,
    outletId: initialData.staff.outletId,
    debounceMs: 450,
    shouldRefreshOnOrderEvent: isOperationalOrderRealtimeEvent,
  });

  async function handleMarkServed(orderId: string, expectedVersion: number) {
    setProcessingOrderId(orderId);
    setFeedback(null);
    try {
      const res = await markOrderServedAction({ orderId, expectedVersion });
      setFeedback({
        type: res.ok ? "success" : "error",
        text: res.message,
      });
      router.refresh();
    } finally {
      setProcessingOrderId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header Bar Layar Antar Pelayan */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-zinc-900 dark:text-slate-100">
            <Utensils className="h-5 w-5 text-slate-700 dark:text-slate-300" />
            Layar Antar Meja ({initialData.readyTickets.length} Pesanan Siap
            Diantar)
          </h1>
          <p className="text-xs text-zinc-600 dark:text-slate-400">
            Ambil pesanan di pass Kitchen dan antar ke meja tujuan. Saat Anda
            menekan <strong>Sudah Diantar</strong>, sesi pantau pelanggan pada
            meja tersebut otomatis selesai.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playWaiterChime();
            }}
          >
            {soundEnabled ? (
              <>
                <Volume2 className="mr-1.5 h-4 w-4" />
                Nada Panggil Aktif
              </>
            ) : (
              <>
                <VolumeX className="mr-1.5 h-4 w-4" />
                Nada Panggil Mati
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => router.refresh()}
          >
            Muat Ulang
          </Button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
              : "border-red-300 bg-red-50 text-red-950 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200"
          }`}
        >
          <span>{feedback.text}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setFeedback(null)}
          >
            Tutup
          </Button>
        </div>
      )}

      {/* Daftar Kartu Pesanan Siap Antar */}
      {initialData.readyTickets.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center text-sm text-zinc-500 dark:text-slate-400">
            Belum ada pesanan yang siap diantar saat ini. Pesanan akan muncul
            otomatis begitu Kitchen menekan tombol <strong>Siap Saji</strong>.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {initialData.readyTickets.map((ticket) => {
            const batchSplit = splitKitchenBatchItems(
              ticket.items,
              ticket.currentKitchenBatch
            );
            return (
            <Card
              key={ticket.id}
              className="flex flex-col justify-between border-2 border-emerald-600 dark:border-emerald-700 bg-white dark:bg-slate-900 shadow-sm"
            >
              <CardHeader className="border-b border-emerald-100 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <Badge variant="success">
                        SIAP DIANTAR
                      </Badge>
                      {ticket.isOpenBill && (
                        <Badge className="bg-emerald-700 text-white">
                          OPEN BILL
                        </Badge>
                      )}
                      {batchSplit.hasAdditionalBatch && (
                        <Badge variant="warning">
                          TAMBAHAN #{ticket.currentKitchenBatch}
                        </Badge>
                      )}
                    </div>
                    <CardTitle className="text-2xl font-extrabold text-zinc-900 dark:text-slate-100">
                      {ticket.tableName}
                    </CardTitle>
                    <CardDescription className="mt-0.5 font-mono text-xs font-semibold text-zinc-700 dark:text-slate-300">
                      Order #{ticket.orderNo} • Siap pukul{" "}
                      {formatTimeWIB(ticket.readyAt)}
                    </CardDescription>
                  </div>

                  {ticket.tableNo !== null && (
                    <div className="flex h-12 w-12 flex-col items-center justify-center rounded-xl bg-zinc-900 dark:bg-slate-800 text-white">
                      <span className="text-[10px] uppercase leading-none opacity-80">
                        Meja
                      </span>
                      <span className="text-lg font-extrabold leading-tight">
                        {ticket.tableNo}
                      </span>
                    </div>
                  )}
                </div>
              </CardHeader>

              <CardContent className="flex flex-1 flex-col justify-between space-y-4 pt-4">
                <div className="space-y-3">
                  <div className="divide-y divide-zinc-200 dark:divide-slate-800">
                    {batchSplit.activeItems.map((item) => (
                      <div key={item.id} className="py-2.5 first:pt-0">
                        <div className="flex items-baseline gap-2.5">
                          <span className="inline-flex min-w-9 items-center justify-center rounded-lg bg-emerald-700 px-2 py-1 text-base font-extrabold text-white">
                            {item.qty}x
                          </span>
                          <span className="text-base font-bold text-zinc-900 dark:text-slate-100">
                            {item.productName}
                          </span>
                        </div>
                        {item.note && (
                          <div className="mt-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-100/80 dark:bg-amber-950/50 px-2.5 py-1 text-xs font-bold text-amber-950 dark:text-amber-200">
                            Catatan: {item.note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {batchSplit.previousItems.length > 0 && (
                    <div className="rounded-lg border border-dashed border-zinc-300 dark:border-slate-700 bg-zinc-50 dark:bg-slate-800/40 px-3 py-2 text-xs text-zinc-500 dark:text-slate-400">
                      <p className="font-semibold">
                        Item Batch Sebelumnya:
                      </p>
                      <p className="mt-0.5">
                        {batchSplit.previousItems
                          .map((p) => `${p.qty}x ${p.productName}`)
                          .join(", ")}
                      </p>
                    </div>
                  )}
                </div>

                <Button
                  type="button"
                  disabled={processingOrderId === ticket.id}
                  onClick={() => handleMarkServed(ticket.id, ticket.version)}
                  className="min-h-12 w-full bg-zinc-900 text-base font-bold text-white hover:bg-zinc-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  <CheckCircle2 className="mr-1.5 h-4 w-4" />
                  {processingOrderId === ticket.id
                    ? "Memproses..."
                    : `Sudah Diantar (${ticket.tableName})`}
                </Button>
              </CardContent>
            </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
