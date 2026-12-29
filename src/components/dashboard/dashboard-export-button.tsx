"use client";

import React, { useState } from "react";
import {
  Download,
  FileSpreadsheet,
  HardDrive,
  Package,
  ShoppingBag,
  ShoppingCart,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";

interface ExportOption {
  key: string;
  label: string;
  desc: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}

const EXCEL_OPTIONS: ExportOption[] = [
  {
    key: "orders",
    label: "Ventes",
    desc: "Commandes, clients, remises, totaux & dettes",
    href: "/api/export/orders",
    icon: ShoppingBag,
    tone: "text-blue-600 bg-blue-50",
  },
  {
    key: "clients",
    label: "Clients",
    desc: "Répertoire clients et coordonnées fiscales",
    href: "/api/export/clients",
    icon: Users,
    tone: "text-indigo-600 bg-indigo-50",
  },
  {
    key: "purchases",
    label: "Achats",
    desc: "Achats fournisseurs, paiements & soldes",
    href: "/api/export/purchases",
    icon: ShoppingCart,
    tone: "text-amber-600 bg-amber-50",
  },
  {
    key: "suppliers",
    label: "Fournisseurs",
    desc: "Fournisseurs et coordonnées fiscales",
    href: "/api/export/suppliers",
    icon: Users,
    tone: "text-orange-600 bg-orange-50",
  },
  {
    key: "stock",
    label: "Stock & Produits",
    desc: "SKU, prix achat/vente, seuils & quantités",
    href: "/api/export/stock",
    icon: Package,
    tone: "text-emerald-600 bg-emerald-50",
  },
  {
    key: "finance",
    label: "Gestion financière",
    desc: "Grand livre, dépenses, charges & ventes",
    href: "/api/export/finance",
    icon: Wallet,
    tone: "text-rose-600 bg-rose-50",
  },
  {
    key: "personnel",
    label: "Personnel & RH",
    desc: "Employés, types de paie, salaires & tarifs",
    href: "/api/export/personnel",
    icon: UserCheck,
    tone: "text-teal-600 bg-teal-50",
  },
];

const PRODUCTION_EXCEL_OPTIONS: ExportOption[] = [
  {
    key: "raw-materials",
    label: "Stock MP",
    desc: "Matières premières, unités, PMP & valeur",
    href: "/api/export/raw-materials",
    icon: Package,
    tone: "text-teal-700 bg-teal-50",
  },
  {
    key: "supplies",
    label: "Consommables",
    desc: "Stock achats / consommables & valeur",
    href: "/api/export/supplies",
    icon: Package,
    tone: "text-sky-700 bg-sky-50",
  },
  {
    key: "finished-products",
    label: "Produits finis",
    desc: "Références PF, coûts, tarifs & stock",
    href: "/api/export/finished-products",
    icon: Package,
    tone: "text-violet-700 bg-violet-50",
  },
  {
    key: "production-runs",
    label: "Lots de production",
    desc: "Historique des fabrications & coûts",
    href: "/api/export/production-runs",
    icon: FileSpreadsheet,
    tone: "text-amber-700 bg-amber-50",
  },
];

export function DashboardExportButton({
  isOwner = false,
  isProductionMode = false,
}: {
  isOwner?: boolean;
  isProductionMode?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const options = isProductionMode
    ? [...EXCEL_OPTIONS, ...PRODUCTION_EXCEL_OPTIONS]
    : EXCEL_OPTIONS;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-semibold text-foreground shadow-sm hover:bg-muted"
      >
        <Download className="h-3.5 w-3.5 text-emerald-600" />
        Exporter
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Exporter les données
                </h2>
                <p className="text-xs text-muted-foreground">
                  Choisissez le module à télécharger en Excel (.csv) ou sauvegardez tout l&apos;ERP.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {options.map((opt) => {
                const Icon = opt.icon;
                return (
                  <a
                    key={opt.key}
                    href={opt.href}
                    onClick={() => setOpen(false)}
                    className="flex items-start gap-3 rounded-xl border border-border bg-background p-3 transition hover:border-primary/40 hover:bg-muted/60"
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${opt.tone}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                        {opt.label}
                        <FileSpreadsheet className="h-3 w-3 text-emerald-600" />
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {opt.desc}
                      </p>
                    </div>
                  </a>
                );
              })}
            </div>

            {isOwner && (
              <div className="border-t border-border pt-3">
                <a
                  href="/api/backup/export"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 transition hover:bg-primary/10"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                      <HardDrive className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-foreground">
                        Sauvegarde complète de l&apos;ERP (.json)
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Toutes les données restaurables après réinstallation
                      </p>
                    </div>
                  </div>
                  <Download className="h-4 w-4 text-primary" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
