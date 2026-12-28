"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { WorkspaceRole } from "@prisma/client";
import {
  Box,
  Factory,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingBag,
  ShoppingCart,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { CodShellData } from "@/lib/queries/cod-shell";
import { ThemeSwitcher } from "./theme-switcher";

interface SidebarProps {
  shell: CodShellData;
  userName: string;
  userRole: WorkspaceRole;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  badgeTone?: "red" | "blue" | "amber";
}

const ROLE_LABELS: Record<WorkspaceRole, string> = {
  OWNER: "Propriétaire",
  ADMIN: "Administrateur",
  CONFIRMATRICE: "Confirmatrice",
  PREPARATEUR: "Préparateur",
};

export function Sidebar({ shell, userName, userRole }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = React.useState(false);
  const [switchingWs, setSwitchingWs] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const navItems: NavItem[] = [
    { label: "Tableau de bord", href: "/", icon: LayoutDashboard },
    {
      label: "Ventes",
      href: "/commandes",
      icon: ShoppingBag,
      badge: shell.pendingConfirmCount,
      badgeTone: "amber",
    },
    ...(shell.workspace.enableClientsModule
      ? [{ label: "Clients & Retours", href: "/clients", icon: Users }]
      : []),
    {
      label: "Achats",
      href: "/achats",
      icon: ShoppingCart,
    },
    ...(shell.workspace.enableSuppliersModule
      ? [{ label: "Fournisseurs", href: "/fournisseurs", icon: Users }]
      : []),
    ...(shell.workspace.enableProductionModule
      ? [{ label: "Produits finis", href: "/produits-finis", icon: Factory }]
      : []),
    {
      label: "Gestion de stock",
      href: "/stock",
      icon: Package,
      badge: shell.lowStockCount,
      badgeTone: "red" as const,
    },
    { label: "Gestion financière", href: "/finance", icon: Wallet },
    ...(shell.workspace.enablePersonnelModule
      ? [{ label: "Personnel", href: "/personnel", icon: UserCheck }]
      : []),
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

  async function handleWorkspaceSwitch(workspaceId: string) {
    if (workspaceId === shell.workspace.id) return;
    setSwitchingWs(true);
    try {
      const res = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setSwitchingWs(false);
    }
  }

  const badgeClass = (tone: NavItem["badgeTone"]) => {
    if (tone === "red") return "bg-red-600 text-white";
    if (tone === "amber") return "bg-amber-500 text-slate-950";
    return "bg-primary text-primary-foreground";
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      {/* En-tête SaaS */}
      <div className="flex h-16 items-center justify-between gap-2 border-b border-sidebar-border px-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm shadow-primary/30">
            <Box className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-sidebar-accent-foreground">
              {shell.workspace.name}
            </p>
            <p className="truncate text-[11px] font-medium text-sidebar-foreground/65">
              {shell.workspace.storeName} · {shell.workspace.currency}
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

      {/* Sélecteur de workspace si multi-boutiques */}
      {shell.workspaces.length > 1 ? (
        <div className="border-b border-sidebar-border px-3 py-2.5">
          <select
            value={shell.workspace.id}
            disabled={switchingWs}
            onChange={(e) => handleWorkspaceSwitch(e.target.value)}
            className="w-full rounded-md border border-sidebar-border bg-sidebar-accent/70 px-2.5 py-1.5 text-xs font-medium text-sidebar-accent-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            {shell.workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {/* Navigation */}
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
                  className={cn(
                    "inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
                    badgeClass(item.badgeTone)
                  )}
                >
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      {/* Pied : Sélecteur de thème + profil utilisateur */}
      <div className="space-y-3 border-t border-sidebar-border p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-sidebar-foreground/60">
            Thème
          </span>
          <ThemeSwitcher />
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-sidebar-accent-foreground">
              {userName}
            </p>
            <p className="truncate text-[11px] text-sidebar-foreground/55">
              {ROLE_LABELS[userRole]}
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
            <span>Quitter</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-sidebar-border bg-sidebar px-4 text-sidebar-accent-foreground lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-1.5 text-sidebar-foreground hover:bg-sidebar-accent"
            aria-label="Ouvrir le menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="truncate text-sm font-semibold">
            {shell.workspace.name}
          </span>
        </div>
        <ThemeSwitcher compact />
      </header>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-sidebar-border lg:block">
        {sidebarContent}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60"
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
