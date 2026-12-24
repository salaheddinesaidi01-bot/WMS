"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";

export type ErpToastType = "ok" | "err";

interface ToastItem {
  id: number;
  type: ErpToastType;
  message: string;
}

const EVENT_NAME = "erp:toast";

export function showErpToast(type: ErpToastType, message: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ type: ErpToastType; message: string }>(EVENT_NAME, {
      detail: { type, message },
    })
  );
}

export function ErpToaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    let seq = 0;
    function onToast(e: Event) {
      const custom = e as CustomEvent<{ type: ErpToastType; message: string }>;
      if (!custom.detail?.message) return;
      seq += 1;
      const id = Date.now() + seq;
      setItems((prev) => [
        ...prev.slice(-3),
        { id, type: custom.detail.type, message: custom.detail.message },
      ]);
      setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.id !== id));
      }, 2000);
    }

    window.addEventListener(EVENT_NAME, onToast);
    return () => window.removeEventListener(EVENT_NAME, onToast);
  }, []);

  if (items.length === 0) return null;

  return (
    <div className="pointer-events-none fixed top-4 left-1/2 z-[100] flex w-full max-w-md -translate-x-1/2 flex-col items-center gap-2 px-4">
      {items.map((item) => (
        <div
          key={item.id}
          className={`pointer-events-auto flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-xl transition-all ${
            item.type === "ok"
              ? "bg-emerald-600 text-white"
              : "bg-rose-600 text-white"
          }`}
        >
          {item.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{item.message}</span>
          <button
            type="button"
            onClick={() =>
              setItems((prev) => prev.filter((x) => x.id !== item.id))
            }
            className="ml-1 rounded-full p-0.5 opacity-80 hover:opacity-100"
            aria-label="Fermer la notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
