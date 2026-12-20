"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Building2,
  FileText,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Package,
  Settings,
  Truck,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { LocalNetworkInfo } from "@/lib/network";
import { LanAddress } from "./lan-address";

interface SidebarProps {
  companyName: string;
  username: string;
  lowStockCount: number;
  networkInfo: LocalNetworkInfo;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function Sidebar({
  companyName,
  username,
  lowStockCount,
  networkInfo,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const navItems: NavItem[] = [
    { label: "Tableau de bord", href: "/", icon: LayoutDashboard },
    {
      label: "Produits",
      href: "/produits",
      icon: Package,
      badge: lowStockCount,
    },
    { label: "Mouvements", href: "/mouvements", icon: ArrowLeftRight },
    { label: "Clients", href: "/clients", icon: Users },
    { label: "Fournisseurs", href: "/fournisseurs", icon: Truck },
    { label: "BL & Factures", href: "/documents", icon: FileText },
    { label: "Paramètres", href: "/parametres", icon: Settings },
  ];

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      {/* En-tête entreprise */}
      <div className="flex h-16 items-center justify-between gap-2 border-b border-sidebar-border px-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary/15 text-sidebar-primary">
            <Building2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-sidebar-accent-foreground">
              {companyName}
            </p>
            <p className="truncate text-[11px] text-sidebar-foreground/60">
              Gestion Stock &amp; Facturation
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-white lg:hidden"
          aria-label="Fermer le menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation principale */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
              )}
            >
              <span className="flex items-center gap-3 truncate">
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    isActive
                      ? "text-sidebar-primary"
                      : "text-sidebar-foreground/60"
                  )}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === "number" && item.badge > 0 ? (
                <span
                  title={`${item.badge} produit(s) en alerte de stock`}
                  className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-semibold tabular-nums text-white"
                >
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      {/* Pied de barre latérale : IP locale + utilisateur + déconnexion */}
      <div className="space-y-3 border-t border-sidebar-border p-3">
        <LanAddress
          url={networkInfo.url}
          ip={networkInfo.ip}
          port={networkInfo.port}
        />

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-sidebar-accent-foreground">
              {username}
            </p>
            <p className="text-[11px] text-sidebar-foreground/50">
              Administrateur
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex items-center gap-1.5 rounded-md border border-sidebar-border px-2.5 py-1.5 text-xs font-medium text-sidebar-foreground/90 transition-colors hover:bg-red-500/15 hover:text-red-300 disabled:opacity-50"
          >
            {loggingOut ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LogOut className="h-3.5 w-3.5" />
            )}
            <span>Déconnexion</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Barre supérieure compacte sur écrans étroits / tablettes */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-sidebar px-4 text-sidebar-accent-foreground lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-1.5 text-sidebar-foreground hover:bg-sidebar-accent"
            aria-label="Ouvrir le menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="truncate text-sm font-semibold">{companyName}</span>
        </div>
        {lowStockCount > 0 ? (
          <Link
            href="/produits?status=low"
            className="inline-flex items-center rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white"
          >
            {lowStockCount} alerte(s)
          </Link>
        ) : null}
      </header>

      {/* Sidebar fixe bureau */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-sidebar-border lg:block">
        {sidebarContent}
      </aside>

      {/* Tiroir mobile / tablette */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r border-sidebar-border shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      ) : null}
    </>
  );
}
