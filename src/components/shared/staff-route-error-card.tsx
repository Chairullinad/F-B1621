"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AlertTriangle, RefreshCw, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function StaffRouteErrorCard({
  error,
  reset,
  scopeLabel,
  title,
  description,
  fallbackHref,
  fallbackLabel,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  scopeLabel: string;
  title: string;
  description: string;
  fallbackHref: string;
  fallbackLabel: string;
}) {
  useEffect(() => {
    console.error(`[StaffRouteError:${scopeLabel}]`, {
      message: error.message,
      digest: error.digest ?? null,
    });
  }, [error, scopeLabel]);

  return (
    <div className="mx-auto max-w-xl py-8">
      <Card className="border-red-200 dark:border-red-900/60 shadow-sm">
        <CardHeader className="space-y-2">
          <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <span className="text-xs font-bold uppercase tracking-wider">
              Gangguan Memuat Halaman
            </span>
          </div>
          <CardTitle className="text-lg font-extrabold text-zinc-900 dark:text-slate-100">
            {title}
          </CardTitle>
          <CardDescription className="text-sm text-zinc-600 dark:text-slate-300">
            {description}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {error.digest && (
            <div className="rounded-lg border border-zinc-200 dark:border-slate-800 bg-zinc-50 dark:bg-slate-900/70 px-3 py-2 text-xs text-zinc-600 dark:text-slate-300">
              Kode Log Server (Coolify Digest):{" "}
              <code className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                {error.digest}
              </code>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={() => reset()}
              className="min-h-[44px] gap-2"
            >
              <RotateCcw className="h-4 w-4" />
              Coba Lagi
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => window.location.reload()}
              className="min-h-[44px] gap-2"
            >
              <RefreshCw className="h-4 w-4" />
              Muat Ulang Penuh
            </Button>

            <Link href={fallbackHref}>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
              >
                {fallbackLabel}
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
