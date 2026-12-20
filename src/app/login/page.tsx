import * as React from "react";
import type { Metadata } from "next";
import { Building2, ShieldCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "Connexion",
};

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  let companyName = "Mini-ERP Stock & Facturation";
  try {
    const settings = await prisma.companySettings.findUnique({
      where: { id: "default" },
      select: { name: true },
    });
    if (settings?.name) {
      companyName = settings.name;
    }
  } catch {
    // Fallback silencieux si la base démarre encore
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
            <Building2 className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {companyName}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Gestion de stock &amp; facturation — Réseau local
          </p>
        </div>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">Connexion</CardTitle>
            <CardDescription>
              Saisissez vos identifiants administrateur pour accéder à
              l&apos;application.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <React.Suspense
              fallback={
                <div className="py-6 text-center text-sm text-muted-foreground">
                  Chargement…
                </div>
              }
            >
              <LoginForm />
            </React.Suspense>
          </CardContent>
        </Card>

        <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-slate-400" />
          <span>Session protégée par cookie HTTP-only signé (JWT)</span>
        </div>
      </div>
    </main>
  );
}
