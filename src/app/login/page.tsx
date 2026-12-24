import * as React from "react";
import type { Metadata } from "next";
import { Box } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LoginForm } from "@/components/auth/login-form";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";

export const metadata: Metadata = {
  title: "Connexion",
};

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center p-4">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
        <ThemeSwitcher />
      </div>

      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/25">
            <Box className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">COD ERP</h1>
          <p className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            ERP Multi-Tenant · E-Commerce COD
          </p>
        </div>

        <Card className="border-border/80 bg-card/90 shadow-xl backdrop-blur-sm">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">Se connecter</CardTitle>
            <CardDescription>
              Entrez vos identifiants pour accéder à votre espace de travail.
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
      </div>
    </main>
  );
}
