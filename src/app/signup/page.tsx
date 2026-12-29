"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Box, Loader2, Rocket } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import {
  ERP_PROFILE_ORDER,
  ERP_PROFILES,
  type ErpModesConfig,
  type ErpProfileKey,
} from "@/lib/erp-config";

export default function SignupPage() {
  const router = useRouter();
  const [companyName, setCompanyName] = React.useState("");
  const [storeName, setStoreName] = React.useState("");
  const [currency, setCurrency] = React.useState("DZD");
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [profile, setProfile] = React.useState<ErpProfileKey>("PME");
  const [erpModes, setErpModes] = React.useState<ErpModesConfig>(ERP_PROFILES.PME.config);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  function chooseProfile(key: ErpProfileKey) {
    setProfile(key);
    setErpModes(ERP_PROFILES[key].config);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName,
          storeName,
          currency,
          name,
          email,
          phone,
          password,
          ...erpModes,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setError(data.error ?? "Impossible de créer l'espace de travail.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Erreur réseau lors de l'inscription.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center p-4 py-12">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
        <ThemeSwitcher />
      </div>

      <div className="w-full max-w-2xl space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/25">
            <Box className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">COD ERP</h1>
          <p className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            Provisionnement Espace de Travail
          </p>
        </div>

        <Card className="border-border/80 bg-card/90 shadow-xl backdrop-blur-sm">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">Créer un espace de travail</CardTitle>
            <CardDescription>
              Provisionnez votre environnement e-commerce COD isolé en quelques
              secondes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error ? (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="companyName">Nom de l&apos;entreprise *</Label>
                  <Input
                    id="companyName"
                    placeholder="Ex : Atlas E-Commerce"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="storeName">Première boutique *</Label>
                  <Input
                    id="storeName"
                    placeholder="Ex : Atlas Boutique"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="name">Votre nom complet *</Label>
                  <Input
                    id="name"
                    placeholder="Amine Khelifi"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="currency">Devise</Label>
                  <Input
                    id="currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="uppercase"
                    required
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="email">E-mail administrateur *</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="admin@boutique.dz"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="phone">Téléphone (DZ)</Label>
                  <Input
                    id="phone"
                    placeholder="+213 550 00 00 00"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Mot de passe sécurisé *</Label>
                <Input
                  id="password"
                  type="password"
                  minLength={6}
                  placeholder="6 caractères minimum"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-3.5">
                <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Choisissez votre mode d&apos;activité (modifiable plus tard dans Paramètres)
                </Label>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {ERP_PROFILE_ORDER.map((key) => {
                    const p = ERP_PROFILES[key];
                    const active = profile === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => chooseProfile(key)}
                        className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                          active
                            ? key === "PRODUCTION"
                              ? "border-teal-600 bg-teal-50/70 ring-1 ring-teal-600 dark:bg-teal-950/30"
                              : "border-primary bg-primary/10 ring-1 ring-primary"
                            : "border-border bg-card hover:bg-muted/40"
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-foreground">
                              {p.label}
                            </span>
                            <span className="shrink-0 rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                              {p.badge}
                            </span>
                          </div>
                          <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
                            {p.description}
                          </p>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {p.includes.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground/80"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-border/60 pt-2.5 text-[11px] sm:grid-cols-3">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={erpModes.enableClientsModule}
                      onChange={(e) =>
                        setErpModes((m) => ({ ...m, enableClientsModule: e.target.checked }))
                      }
                    />
                    <span>Clients &amp; Retours</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={erpModes.enableSuppliersModule}
                      onChange={(e) =>
                        setErpModes((m) => ({ ...m, enableSuppliersModule: e.target.checked }))
                      }
                    />
                    <span>Fournisseurs</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={erpModes.enablePersonnelModule}
                      onChange={(e) =>
                        setErpModes((m) => ({ ...m, enablePersonnelModule: e.target.checked }))
                      }
                    />
                    <span>Personnel</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={erpModes.showFiscalFields}
                      onChange={(e) =>
                        setErpModes((m) => ({ ...m, showFiscalFields: e.target.checked }))
                      }
                    />
                    <span>Champs fiscaux</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-teal-700 dark:text-teal-400">
                    <input
                      type="checkbox"
                      checked={erpModes.enableProductionModule}
                      onChange={(e) =>
                        setErpModes((m) => ({ ...m, enableProductionModule: e.target.checked }))
                      }
                    />
                    <span>Mode Production (MP)</span>
                  </label>
                </div>
              </div>

              <Button type="submit" className="w-full font-semibold" disabled={loading}>
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Rocket className="h-4 w-4" />
                )}
                Provisionner l&apos;espace de travail
              </Button>

              <p className="text-center text-xs text-muted-foreground">
                Déjà inscrit ?{" "}
                <Link href="/login" className="text-primary hover:underline">
                  Se connecter
                </Link>
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
