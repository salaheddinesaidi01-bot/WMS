"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  createCategory,
  deleteCategory,
  updateCategory,
} from "@/lib/actions/catalog";
import type { CategoryDTO } from "@/lib/types/stock";

interface CategoryManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: CategoryDTO[];
}

export function CategoryManagerDialog({
  open,
  onOpenChange,
  categories,
}: CategoryManagerDialogProps) {
  const router = useRouter();
  const [newName, setNewName] = React.useState("");
  const [newDescription, setNewDescription] = React.useState("");
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingName, setEditingName] = React.useState("");
  const [editingDescription, setEditingDescription] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) {
      setError(null);
      setEditingId(null);
    }
  }, [open]);

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusyId("create");
    try {
      const res = await createCategory({
        name: newName,
        description: newDescription,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setNewName("");
      setNewDescription("");
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveEdit(id: string) {
    setError(null);
    setBusyId(id);
    try {
      const res = await updateCategory(id, {
        name: editingName,
        description: editingDescription,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setEditingId(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    setBusyId(id);
    try {
      const res = await deleteCategory(id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Gestion des catégories</DialogTitle>
          <DialogDescription>
            Organisez vos articles par famille. La suppression d&apos;une
            catégorie ne supprime pas ses produits.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <form onSubmit={handleCreate} className="flex flex-col gap-2 sm:flex-row">
          <Input
            placeholder="Nom de la catégorie"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
            className="sm:flex-1"
          />
          <Input
            placeholder="Description (optionnel)"
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            className="sm:flex-1"
          />
          <Button type="submit" disabled={busyId === "create"} className="shrink-0">
            {busyId === "create" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Ajouter
          </Button>
        </form>

        <div className="max-h-72 space-y-2 overflow-y-auto border-t pt-3">
          {categories.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Aucune catégorie enregistrée pour le moment.
            </p>
          ) : (
            categories.map((cat) => {
              const isEditing = editingId === cat.id;
              const isBusy = busyId === cat.id;

              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2"
                >
                  {isEditing ? (
                    <div className="flex flex-1 flex-col gap-2 sm:flex-row">
                      <Input
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        className="h-8 text-sm"
                        autoFocus
                      />
                      <Input
                        value={editingDescription}
                        onChange={(e) => setEditingDescription(e.target.value)}
                        placeholder="Description"
                        className="h-8 text-sm"
                      />
                    </div>
                  ) : (
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">
                          {cat.name}
                        </span>
                        <Badge variant="secondary" className="tabular-nums">
                          {cat.productCount}
                        </Badge>
                      </div>
                      {cat.description ? (
                        <p className="truncate text-xs text-muted-foreground">
                          {cat.description}
                        </p>
                      ) : null}
                    </div>
                  )}

                  <div className="flex shrink-0 items-center gap-1">
                    {isEditing ? (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-emerald-700 hover:bg-emerald-50"
                          onClick={() => handleSaveEdit(cat.id)}
                          disabled={isBusy}
                          title="Enregistrer"
                        >
                          {isBusy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Check className="h-4 w-4" />
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => setEditingId(null)}
                          disabled={isBusy}
                          title="Annuler"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => {
                            setEditingId(cat.id);
                            setEditingName(cat.name);
                            setEditingDescription(cat.description ?? "");
                          }}
                          disabled={isBusy}
                          title="Renommer"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:bg-red-50 hover:text-destructive"
                          onClick={() => handleDelete(cat.id)}
                          disabled={isBusy}
                          title="Supprimer"
                        >
                          {isBusy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
