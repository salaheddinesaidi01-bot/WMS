"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Search, Trash2, Truck } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { deleteSupplier } from "@/lib/actions/parties";
import type { SupplierListItemDTO } from "@/lib/types/erp";
import { PartyFormDialog } from "./party-form-dialog";

export function SuppliersView({
  suppliers,
}: {
  suppliers: SupplierListItemDTO[];
}) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<SupplierListItemDTO | null>(null);
  const [deleting, setDeleting] = React.useState<SupplierListItemDTO | null>(
    null
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((s) =>
      [s.name, s.phone, s.email, s.address, s.nif, s.rc]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [suppliers, search]);

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title="Fournisseurs"
        description={`${suppliers.length} fournisseur(s) enregistré(s)`}
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Nouveau fournisseur
          </Button>
        }
      />

      <div className="flex-1 space-y-4 p-6">
        <Card>
          <CardContent className="p-4">
            <div className="relative max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Rechercher un fournisseur…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          {filtered.length === 0 ? (
            <CardContent className="flex flex-col items-center justify-center py-14 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Truck className="h-6 w-6" />
              </div>
              <p className="text-sm font-medium text-foreground">
                {suppliers.length === 0
                  ? "Aucun fournisseur enregistré"
                  : "Aucun résultat"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Associez vos fournisseurs aux mouvements d&apos;entrée en stock.
              </p>
            </CardContent>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fournisseur</TableHead>
                  <TableHead>Téléphone</TableHead>
                  <TableHead>Identifiants fiscaux</TableHead>
                  <TableHead className="text-right">Entrées stock</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      <div className="font-medium text-foreground">{s.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {s.address || s.email || "—"}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {s.phone || "—"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {s.nif ? <div>NIF : {s.nif}</div> : null}
                      {s.rc ? <div>RC : {s.rc}</div> : null}
                      {!s.nif && !s.rc ? "—" : null}
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge variant="secondary" className="tabular-nums">
                        {s.movementCount}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title="Modifier"
                          onClick={() => {
                            setEditing(s);
                            setDialogOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:bg-red-50 hover:text-destructive"
                          title="Supprimer"
                          onClick={() => setDeleting(s)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>

      <PartyFormDialog
        kind="supplier"
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        party={editing}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Supprimer ce fournisseur ?"
        description={
          deleting
            ? `Voulez-vous supprimer « ${deleting.name} » ? Les mouvements déjà enregistrés seront conservés.`
            : ""
        }
        onConfirm={async () => {
          if (!deleting) return { ok: false, error: "Aucun fournisseur." };
          const res = await deleteSupplier(deleting.id);
          if (res.ok) router.refresh();
          return res;
        }}
      />
    </div>
  );
}
