"use client";

import React, { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, AlertCircle, Download, HardDrive, RefreshCw, Save, Upload, Trash2 } from "lucide-react";
import { updateWorkspaceSettings } from "@/lib/actions/settings";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import { showErpToast } from "@/components/ui/erp-toast";
import { ERP_PROFILES, type ErpProfitMode, type ErpProfileKey } from "@/lib/erp-config";
import type { BackupFileInfo } from "@/lib/backup";

interface SettingsViewProps {
  isOwner?: boolean;
  initialBackups?: BackupFileInfo[];
  initial: {
    storeName: string;
    phone: string;
    email: string;
    address: string;
    rc: string;
    nif: string;
    nis: string;
    ai: string;
    logoDataUrl: string;
    vatRate: number;
    defaultShippingFee: number;
    currency: string;
    requireSupplierOnPurchase: boolean;
    requireClientOnSale: boolean;
    showFiscalFields: boolean;
    profitMode: ErpProfitMode;
    enableClientsModule: boolean;
    enableSuppliersModule: boolean;
    enablePersonnelModule: boolean;
    enableProductionModule: boolean;
  };
}

export function SettingsView({
  initial,
  isOwner = false,
  initialBackups = [],
}: SettingsViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [backups, setBackups] = useState<BackupFileInfo[]>(initialBackups);
  const [backupBusy, setBackupBusy] = useState(false);

  async function handleRunAutoBackup() {
    setBackupBusy(true);
    try {
      const res = await fetch("/api/backup/auto", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        showErpToast("err", data.error ?? "Erreur lors de la sauvegarde.");
        return;
      }
      if (Array.isArray(data.backups)) setBackups(data.backups);
      showErpToast("ok", "Sauvegarde automatique effectuée.");
    } catch {
      showErpToast("err", "Impossible de créer la sauvegarde.");
    } finally {
      setBackupBusy(false);
    }
  }

  async function handleRestoreBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (
      !window.confirm(
        `Restaurer la sauvegarde « ${file.name} » ? Les données actuelles de votre boutique seront remplacées par celles du fichier.`
      )
    ) {
      return;
    }
    setBackupBusy(true);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await fetch("/api/backup/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(json),
      });
      const data = await res.json();
      if (!res.ok) {
        showErpToast("err", data.error ?? "Échec de la restauration.");
        return;
      }
      showErpToast("ok", "Sauvegarde restaurée avec succès !");
      router.refresh();
    } catch {
      showErpToast("err", "Fichier de sauvegarde invalide.");
    } finally {
      setBackupBusy(false);
    }
  }

  const [storeName, setStoreName] = useState(initial.storeName);
  const [phone, setPhone] = useState(initial.phone);
  const [email, setEmail] = useState(initial.email);
  const [address, setAddress] = useState(initial.address);
  const [rc, setRc] = useState(initial.rc);
  const [nif, setNif] = useState(initial.nif);
  const [nis, setNis] = useState(initial.nis);
  const [ai, setAi] = useState(initial.ai);
  const [logoDataUrl, setLogoDataUrl] = useState(initial.logoDataUrl);
  const [vatRate, setVatRate] = useState(String(initial.vatRate));
  const [requireSupplierOnPurchase, setRequireSupplierOnPurchase] = useState(
    initial.requireSupplierOnPurchase
  );
  const [requireClientOnSale, setRequireClientOnSale] = useState(
    initial.requireClientOnSale
  );
  const [showFiscalFields, setShowFiscalFields] = useState(initial.showFiscalFields);
  const [profitMode, setProfitMode] = useState<ErpProfitMode>(initial.profitMode);
  const [enableClientsModule, setEnableClientsModule] = useState(
    initial.enableClientsModule
  );
  const [enableSuppliersModule, setEnableSuppliersModule] = useState(
    initial.enableSuppliersModule
  );
  const [enablePersonnelModule, setEnablePersonnelModule] = useState(
    initial.enablePersonnelModule
  );
  const [enableProductionModule, setEnableProductionModule] = useState(
    initial.enableProductionModule
  );
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    msg: string;
  } | null>(null);

  function applyProfile(key: ErpProfileKey) {
    const c = ERP_PROFILES[key].config;
    setRequireSupplierOnPurchase(c.requireSupplierOnPurchase);
    setRequireClientOnSale(c.requireClientOnSale);
    setShowFiscalFields(c.showFiscalFields);
    setProfitMode(c.profitMode);
    setEnableClientsModule(c.enableClientsModule);
    setEnableSuppliersModule(c.enableSuppliersModule);
    setEnablePersonnelModule(c.enablePersonnelModule);
    setEnableProductionModule(c.enableProductionModule);
  }

  useEffect(() => {
    if (feedback) showErpToast(feedback.type, feedback.msg);
  }, [feedback]);

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setFeedback({ type: "err", msg: "Le logo ne doit pas dépasser 1 Mo." });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await updateWorkspaceSettings({
        storeName,
        phone,
        email,
        address,
        rc,
        nif,
        nis,
        ai,
        logoDataUrl,
        vatRate: Number(vatRate),
        defaultShippingFee: 0,
        requireSupplierOnPurchase,
        requireClientOnSale,
        showFiscalFields,
        profitMode,
        enableClientsModule,
        enableSuppliersModule,
        enablePersonnelModule,
        enableProductionModule,
      });
      if (!res.ok) {
        setFeedback({ type: "err", msg: res.error ?? "Erreur." });
        return;
      }
      setFeedback({ type: "ok", msg: "Paramètres enregistrés avec succès." });
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Paramètres
        </h1>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Sélecteur de thème de l'ERP */}
      <div className="max-w-3xl rounded-xl border border-border bg-card p-6 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Thème de l&apos;ERP
            </h2>
            <p className="text-xs text-muted-foreground">
              Choisissez la palette visuelle de votre interface (Émeraude, Classique ou Ardoise).
            </p>
          </div>
          <ThemeSwitcher />
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="max-w-3xl rounded-xl border border-border bg-card p-6 space-y-6"
      >
        {/* Logo entreprise pour BL & Facture */}
        <div>
          <h2 className="text-sm font-semibold text-foreground mb-3">
            Logo de l&apos;entreprise (BL &amp; Factures)
          </h2>
          <div className="flex flex-wrap items-center gap-4">
            {logoDataUrl ? (
              <div className="flex items-center gap-3 rounded-lg border border-border bg-background p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={logoDataUrl}
                  alt="Logo entreprise"
                  className="h-14 w-auto max-w-[160px] object-contain"
                />
                <button
                  type="button"
                  onClick={() => setLogoDataUrl("")}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Supprimer
                </button>
              </div>
            ) : (
              <div className="flex h-16 w-40 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
                Aucun logo
              </div>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-muted">
              <Upload className="h-3.5 w-3.5" />
              Importer un logo (PNG, JPG)
              <input
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div className="border-t border-border pt-5">
          <h2 className="text-sm font-semibold text-foreground mb-3">
            Identité de l&apos;entreprise
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Nom de l&apos;entreprise *
              </label>
              <input
                required
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Téléphone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Adresse
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
            </div>
          </div>
        </div>

        <div className="border-t border-border pt-5">
          <h2 className="text-sm font-semibold text-foreground mb-3">
            Champs fiscaux &amp; Facturation
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                RC
              </label>
              <input
                type="text"
                value={rc}
                onChange={(e) => setRc(e.target.value)}
                placeholder="16/00-..."
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                NIF
              </label>
              <input
                type="text"
                value={nif}
                onChange={(e) => setNif(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                NIS
              </label>
              <input
                type="text"
                value={nis}
                onChange={(e) => setNis(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                AI
              </label>
              <input
                type="text"
                value={ai}
                onChange={(e) => setAi(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
              />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                TVA par défaut (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={vatRate}
                onChange={(e) => setVatRate(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Devise
              </label>
              <input
                type="text"
                disabled
                value={initial.currency}
                className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground"
              />
            </div>
          </div>
        </div>

        {/* Modes de travail flexibles */}
        <div className="space-y-4 border-t border-border pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Modes de travail</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyProfile("SOLO")}
                className="rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium hover:bg-muted"
              >
                Boutique / Détail
              </button>
              <button
                type="button"
                onClick={() => applyProfile("RESELLER")}
                className="rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium hover:bg-muted"
              >
                Revendeur (Achat-Revente)
              </button>
              <button
                type="button"
                onClick={() => applyProfile("PME")}
                className="rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium hover:bg-muted"
              >
                Grossiste / Demi-gros (PME)
              </button>
              <button
                type="button"
                onClick={() => applyProfile("PRODUCTION")}
                className="rounded-lg border border-teal-300 bg-teal-50/50 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100/70 dark:border-teal-800 dark:bg-teal-950/30 dark:text-teal-300"
              >
                Production (MP)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm">
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3.5 py-2.5 cursor-pointer">
              <span className="text-xs font-medium">Fournisseur obligatoire sur les achats</span>
              <input
                type="checkbox"
                checked={requireSupplierOnPurchase}
                onChange={(e) => setRequireSupplierOnPurchase(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3.5 py-2.5 cursor-pointer">
              <span className="text-xs font-medium">Client obligatoire sur les ventes</span>
              <input
                type="checkbox"
                checked={requireClientOnSale}
                onChange={(e) => setRequireClientOnSale(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3.5 py-2.5 cursor-pointer">
              <span className="text-xs font-medium">Afficher champs fiscaux (RC, NIF, NIS, AI)</span>
              <input
                type="checkbox"
                checked={showFiscalFields}
                onChange={(e) => setShowFiscalFields(e.target.checked)}
              />
            </label>
            <div className="space-y-1 rounded-lg border border-border bg-background px-3.5 py-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium">Calcul du résultat</span>
                <select
                  value={profitMode}
                  onChange={(e) => setProfitMode(e.target.value as ErpProfitMode)}
                  className="rounded-md border border-border bg-card px-2 py-1 text-xs"
                >
                  <option value="REAL">Bénéfice réel (Option A)</option>
                  <option value="CASH">Trésorerie pure (Option B)</option>
                </select>
              </div>
              <p className="text-[11px] leading-snug text-muted-foreground">
                {profitMode === "REAL"
                  ? "Option A : déduit le coût des articles vendus uniquement (les achats non vendus restent dans la Valeur stockée)."
                  : "Option B : déduit directement les achats payés du mois, sans tenir compte du stock restant."}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-sm">
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3.5 py-2.5 cursor-pointer">
              <span className="text-xs font-medium">Module Clients &amp; Retours</span>
              <input
                type="checkbox"
                checked={enableClientsModule}
                onChange={(e) => setEnableClientsModule(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3.5 py-2.5 cursor-pointer">
              <span className="text-xs font-medium">Module Fournisseurs</span>
              <input
                type="checkbox"
                checked={enableSuppliersModule}
                onChange={(e) => setEnableSuppliersModule(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3.5 py-2.5 cursor-pointer">
              <span className="text-xs font-medium">Module Personnel</span>
              <input
                type="checkbox"
                checked={enablePersonnelModule}
                onChange={(e) => setEnablePersonnelModule(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-teal-300 bg-teal-50/40 dark:bg-teal-950/20 px-3.5 py-2.5 cursor-pointer">
              <span className="text-xs font-semibold text-teal-800 dark:text-teal-300">Mode Production (MP &amp; Produits finis)</span>
              <input
                type="checkbox"
                checked={enableProductionModule}
                onChange={(e) => setEnableProductionModule(e.target.checked)}
              />
            </label>
          </div>
        </div>

        <div className="flex justify-end border-t border-border pt-4">
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {isPending ? "Enregistrement..." : "Enregistrer les paramètres"}
          </button>
        </div>
      </form>

      {/* Section Sauvegardes automatiques (OWNER) */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Sauvegardes automatiques
              </h2>
              <p className="text-xs text-muted-foreground">
                Automatique chaque jour à 23:59 (heure d&apos;Algérie) · Dossier <code className="rounded bg-muted px-1 py-0.5 text-[10px]">backups/</code> · 30 derniers fichiers conservés
              </p>
            </div>
          </div>
          {isOwner && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={backupBusy}
                onClick={handleRunAutoBackup}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${backupBusy ? "animate-spin" : ""}`} />
                Sauvegarder maintenant
              </button>
              <label
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100 ${
                  backupBusy ? "pointer-events-none opacity-50" : ""
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                Restaurer (.json)
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleRestoreBackup}
                  className="hidden"
                />
              </label>
              <a
                href="/api/backup/export"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" />
                Télécharger (.json)
              </a>
            </div>
          )}
        </div>

        {!isOwner ? (
          <p className="text-xs text-muted-foreground">
            La gestion et le téléchargement des sauvegardes sont réservés au propriétaire du compte.
          </p>
        ) : backups.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Aucune sauvegarde enregistrée pour le moment.
          </p>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Fichier</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2 text-right">Taille</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {backups.slice(0, 10).map((b) => (
                  <tr key={b.filename} className="hover:bg-muted/30">
                    <td className="px-3 py-2 font-mono text-foreground">{b.filename}</td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {new Date(b.createdAt).toLocaleString("fr-FR")}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      {(b.sizeBytes / 1024).toFixed(1)} Ko
                    </td>
                    <td className="px-3 py-2 text-right">
                      <a
                        href={`/api/backup/download?file=${encodeURIComponent(b.filename)}`}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium hover:bg-muted"
                      >
                        <Download className="h-3 w-3" />
                        Télécharger
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
