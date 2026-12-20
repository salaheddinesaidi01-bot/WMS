"use client";

import * as React from "react";
import { Check, Copy, Wifi } from "lucide-react";

interface LanAddressProps {
  url: string;
  ip: string;
  port: number;
}

export function LanAddress({ url, ip, port }: LanAddressProps) {
  const [copied, setCopied] = React.useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Le presse-papiers peut être bloqué en HTTP sur certains navigateurs
    }
  }

  return (
    <div className="rounded-md border border-sidebar-border bg-white/[0.04] px-3 py-2.5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-sidebar-foreground/60">
          <Wifi className="h-3.5 w-3.5 text-emerald-400" />
          Réseau local (LAN)
        </span>
        <button
          type="button"
          onClick={handleCopy}
          title="Copier l'adresse réseau"
          className="rounded p-1 text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
      <p className="truncate font-mono text-xs font-medium text-sidebar-accent-foreground">
        http://{ip}:{port}
      </p>
      <p className="mt-0.5 text-[10px] text-sidebar-foreground/50">
        {copied ? "Adresse copiée !" : "Accès pour les autres PC"}
      </p>
    </div>
  );
}
