"use client";

import * as React from "react";
import { Moon, Palette, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { type AppTheme, useAppTheme } from "./theme-provider";

const OPTIONS: Array<{
  id: AppTheme;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "light", label: "Émeraude", icon: Sun },
  { id: "blue", label: "Classique", icon: Palette },
  { id: "dark", label: "Ardoise", icon: Moon },
];

export function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useAppTheme();

  return (
    <div
      role="group"
      aria-label="Sélecteur de thème"
      className="inline-flex items-center rounded-lg border bg-card/80 p-1 shadow-sm backdrop-blur-sm"
    >
      {OPTIONS.map((option) => {
        const Icon = option.icon;
        const active = theme === option.id;
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => setTheme(option.id)}
            aria-pressed={active}
            title={`Thème ${option.label}`}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              active
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {!compact ? <span>{option.label}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
