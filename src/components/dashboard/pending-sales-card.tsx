"use client";

import React, { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { transitionOrderStatus } from "@/lib/actions/orders";
import { showErpToast } from "@/components/ui/erp-toast";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export interface PendingSaleItem {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  wilayaLabel: string;
  totalCOD: number;
  itemsCount: number;
  createdAt: string;
}

export function PendingSalesCard({
  orders,
  currency,
}: {
  orders: PendingSaleItem[];
  currency: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  if (orders.length === 0) return null;

  function handleAction(o: PendingSaleItem, target: "DELIVERED" | "CANCELLED") {
    startTransition(async () => {
      const res = await transitionOrderStatus(o.id, target);
      if (!res.ok) {
        showErpToast("err", res.error ?? "Action impossible.");
        return;
      }
      showErpToast(
        "ok",
        target === "DELIVERED"
          ? `Vente confirmée & livrée ! (${o.orderNumber})`
          : `Vente ${o.orderNumber} annulée.`
      );
      router.refresh();
    });
  }

  return (
    <Card className="border-amber-300/80 bg-amber-50/40 dark:bg-amber-950/10">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-600" />
            <CardTitle className="text-sm font-semibold text-amber-950 dark:text-amber-200">
              Ventes en attente de confirmation ({orders.length})
            </CardTitle>
          </div>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
            À confirmer
          </span>
        </div>
        <CardDescription className="text-xs text-amber-800/80 dark:text-amber-300/80">
          Ces ventes n&apos;ont pas encore été confirmées : validez-les en 1 clic pour déduire le stock et les compter en Finance.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {orders.map((o) => (
          <div
            key={o.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200/80 bg-card px-3.5 py-2.5 text-sm"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-primary">
                  {o.orderNumber}
                </span>
                <span className="font-medium text-foreground">{o.customerName}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  ({o.customerPhone})
                </span>
              </div>
              <div className="text-xs text-muted-foreground">
                {formatDateTime(o.createdAt)} · {o.wilayaLabel} · {o.itemsCount} article(s)
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="mr-1 font-mono text-sm font-bold text-foreground">
                {formatCurrency(o.totalCOD, currency)}
              </span>
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleAction(o, "DELIVERED")}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confirmer (Livrée)
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleAction(o, "CANCELLED")}
                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-background px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                Annuler
              </button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
