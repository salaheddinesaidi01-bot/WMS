"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  DatabaseBackup,
  Download,
  ImagePlus,
  KeyRound,
  Loader2,
  Save,
  Trash2,
  Wifi,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  changeAdminPassword,
  updateCompanySettings,
} from "@/lib/actions/settings";
import type { LocalNetworkInfo } from "@/lib/network";

export interface CompanySettingsDTO {
  name: string;
  address: string;
  phone: string;
  email: string;
  logo: string | null;
  rc: string;
  nif: string;
  nis: string;
  ai: string;
  defaultCurrency: string;
  defaultVatRate: number;
  blPrefix: string;
  invoicePrefix: string;
}

interface SettingsViewProps {
  settings: CompanySettingsDTO;
  networkInfo: LocalNetworkInfo;
}

export function SettingsView({ settings, networkInfo }: SettingsViewProps) {
  const router = useRouter();

  // Profil entreprise
  const [name, setName] = React.useState(settings.name);
  const [address, setAddress] = React.useState(settings.address);
  const [phone, setPhone] = React.useState(settings.phone);
  const [email, setEmail] = React.useState(settings.email);
  const [logo, setLogo] = React.useState<string | null>(settings.logo);
  const [rc, setRc] = React.useState(settings.rc);
  const [nif, setNif] = React.useState(settings.nif);
  const [nis, setNis] = React.useState(settings.nis);
  const [ai, setAi] = React.useState(settings.ai);
  const [defaultCurrency, setDefaultCurrency] = React.useState(
    settings.defaultCurrency
  );
  const [defaultVatRate, setDefaultVatRate] = React.useState(
    String(settings.defaultVatRate)
  );
  const [blPrefix, setBlPrefix] = React.useState(settings.blPrefix);
  const [invoicePrefix, setInvoicePrefix] = React.useState(
    settings.invoicePrefix
  );
  const [companyBusy, setCompanyBusy] = React.useState(false);
  const [companyFeedback, setCompanyFeedback] = React.useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);

  // Mot de passe admin
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [passwordBusy, setPasswordBusy] = React.useState(false);
  const [passwordFeedback, setPasswordFeedback] = React.useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);

  // Sauvegarde
  const [backupBusy, setBackupBusy] = React.useState<"sql" | "json" | null>(
    null
  );
  const [backupFeedback, setBackupFeedback] = React.useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);

  function handleLogoUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setCompanyFeedback({
        kind: "error",
        text: "Formats acceptés : PNG, JPEG ou WEBP.",
      });
      return;
    }
    if (file.size > 1_000_000) {
      setCompanyFeedback({
        kind: "error",
        text: "Le logo ne doit pas dépasser 1 Mo.",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogo(reader.result);
        setCompanyFeedback(null);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveCompany(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCompanyFeedback(null);
    setCompanyBusy(true);
    try {
      const res = await updateCompanySettings({
        name,
        address,
        phone,
        email,
        logo,
        rc,
        nif,
        nis,
        ai,
        defaultCurrency,
        defaultVatRate: Number(defaultVatRate),
        blPrefix,
        invoicePrefix,
      });
      if (!res.ok) {
        setCompanyFeedback({ kind: "error", text: res.error });
        return;
      }
      setCompanyFeedback({
        kind: "success",
        text: res.message ?? "Paramètres enregistrés.",
      });
      router.refresh();
    } finally {
      setCompanyBusy(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPasswordFeedback(null);
    setPasswordBusy(true);
    try {
      const res = await changeAdminPassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      if (!res.ok) {
        setPasswordFeedback({ kind: "error", text: res.error });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordFeedback({
        kind: "success",
        text: res.message ?? "Mot de passe mis à jour.",
      });
    } finally {
      setPasswordBusy(false);
    }
  }

  async function handleBackup(format: "sql" | "json") {
    setBackupFeedback(null);
    setBackupBusy(format);
    try {
      const response = await fetch(`/api/backup?format=${format}`);
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setBackupFeedback({
          kind: "error",
          text: data.error ?? "Impossible de télécharger la sauvegarde.",
        });
        return;
      }
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="([^"]+)"/);
      const filename =
        match?.[1] ?? `wms-backup.${format === "sql" ? "sql" : "json"}`;

      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);

      setBackupFeedback({
        kind: "success",
        text: `Sauvegarde téléchargée : ${filename}`,
      });
    } catch {
      setBackupFeedback({
        kind: "error",
        text: "Erreur réseau lors de la sauvegarde.",
      });
    } finally {
      setBackupBusy(null);
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title="Paramètres & Sauvegarde"
        description="Profil entreprise, fiscalité, numérotation des documents, sécurité et export de la base."
      />

      <div className="flex-1 space-y-6 p-6">
        {/* Entreprise & Fiscalité */}
        <form onSubmit={handleSaveCompany}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Building2 className="h-4 w-4 text-primary" />
                Profil de l&apos;entreprise
              </CardTitle>
              <CardDescription>
                Ces informations apparaissent automatiquement sur l&apos;en-tête
                de vos Bons de Livraison et Factures PDF.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {companyFeedback ? (
                <Alert
                  variant={
                    companyFeedback.kind === "error" ? "destructive" : "success"
                  }
                >
                  {companyFeedback.kind === "error" ? (
                    <AlertCircle className="h-4 w-4" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <AlertDescription>{companyFeedback.text}</AlertDescription>
                </Alert>
              ) : null}

              {/* Logo */}
              <div className="flex flex-col gap-3 rounded-md border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                  <div className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded border bg-white p-1">
                    {logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={logo}
                        alt="Logo entreprise"
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-muted-foreground">
                        Aucun logo
                      </span>
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-medium">Logo entreprise</p>
                    <p className="text-xs text-muted-foreground">
                      PNG, JPG ou WEBP (1 Mo max). Inclus dans les PDF.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Label
                    htmlFor="logo-upload"
                    className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-xs font-medium shadow-sm hover:bg-accent"
                  >
                    <ImagePlus className="h-4 w-4" />
                    Importer un logo
                  </Label>
                  <input
                    id="logo-upload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoUpload}
                    className="sr-only"
                  />
                  {logo ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:bg-red-50"
                      onClick={() => setLogo(null)}
                      title="Retirer le logo"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="comp-name">Raison sociale *</Label>
                  <Input
                    id="comp-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="comp-phone">Téléphone</Label>
                  <Input
                    id="comp-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="comp-email">Email</Label>
                  <Input
                    id="comp-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="comp-address">Adresse</Label>
                  <Textarea
                    id="comp-address"
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-4 border-t pt-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <Label htmlFor="comp-rc">RC</Label>
                  <Input
                    id="comp-rc"
                    value={rc}
                    onChange={(e) => setRc(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="comp-nif">NIF</Label>
                  <Input
                    id="comp-nif"
                    value={nif}
                    onChange={(e) => setNif(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="comp-nis">NIS</Label>
                  <Input
                    id="comp-nis"
                    value={nis}
                    onChange={(e) => setNis(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="comp-ai">AI</Label>
                  <Input
                    id="comp-ai"
                    value={ai}
                    onChange={(e) => setAi(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-4 border-t pt-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <Label htmlFor="comp-currency">Devise par défaut</Label>
                  <Input
                    id="comp-currency"
                    value={defaultCurrency}
                    onChange={(e) => setDefaultCurrency(e.target.value)}
                    className="uppercase"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="comp-vat">TVA par défaut (%)</Label>
                  <Input
                    id="comp-vat"
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={defaultVatRate}
                    onChange={(e) => setDefaultVatRate(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="comp-bl-prefix">Préfixe BL</Label>
                  <Input
                    id="comp-bl-prefix"
                    value={blPrefix}
                    onChange={(e) => setBlPrefix(e.target.value)}
                    className="uppercase"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="comp-inv-prefix">Préfixe Facture</Label>
                  <Input
                    id="comp-inv-prefix"
                    value={invoicePrefix}
                    onChange={(e) => setInvoicePrefix(e.target.value)}
                    className="uppercase"
                    required
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <Button type="submit" disabled={companyBusy}>
                  {companyBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Enregistrer les paramètres
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Changement mot de passe */}
          <form onSubmit={handleChangePassword}>
            <Card className="h-full">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <KeyRound className="h-4 w-4 text-primary" />
                  Sécurité — Mot de passe admin
                </CardTitle>
                <CardDescription>
                  Pensez à remplacer le mot de passe initial (admin123) avant la
                  mise en production.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {passwordFeedback ? (
                  <Alert
                    variant={
                      passwordFeedback.kind === "error"
                        ? "destructive"
                        : "success"
                    }
                  >
                    <AlertDescription>{passwordFeedback.text}</AlertDescription>
                  </Alert>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="pwd-current">Mot de passe actuel</Label>
                  <Input
                    id="pwd-current"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pwd-new">Nouveau mot de passe</Label>
                  <Input
                    id="pwd-new"
                    type="password"
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pwd-confirm">Confirmer le nouveau</Label>
                  <Input
                    id="pwd-confirm"
                    type="password"
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>

                <Button type="submit" disabled={passwordBusy}>
                  {passwordBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <KeyRound className="h-4 w-4" />
                  )}
                  Mettre à jour le mot de passe
                </Button>
              </CardContent>
            </Card>
          </form>

          {/* Sauvegarde & Réseau */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <DatabaseBackup className="h-4 w-4 text-primary" />
                  Sauvegarde de la base PostgreSQL
                </CardTitle>
                <CardDescription>
                  Téléchargez régulièrement une copie de vos données (disque
                  externe ou clé USB).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {backupFeedback ? (
                  <Alert
                    variant={
                      backupFeedback.kind === "error"
                        ? "destructive"
                        : "success"
                    }
                  >
                    <AlertDescription>{backupFeedback.text}</AlertDescription>
                  </Alert>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={backupBusy !== null}
                    onClick={() => handleBackup("sql")}
                  >
                    {backupBusy === "sql" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    Sauvegarde SQL (pg_dump)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={backupBusy !== null}
                    onClick={() => handleBackup("json")}
                  >
                    {backupBusy === "json" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    Export JSON complet
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  L&apos;export SQL utilise <code className="font-mono">pg_dump</code>{" "}
                  (embarqué automatiquement dans l&apos;installateur Windows
                  Electron). L&apos;export JSON fonctionne partout sans
                  dépendance externe.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Wifi className="h-4 w-4 text-emerald-600" />
                  Accès réseau local (LAN)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-sm">
                <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2">
                  <span className="text-muted-foreground">URL serveur</span>
                  <span className="font-mono font-semibold">
                    {networkInfo.url}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Ouvrez le port TCP <strong>{networkInfo.port}</strong> en
                  entrée dans le pare-feu Windows (réseau privé) pour autoriser
                  les autres PC du bureau.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
