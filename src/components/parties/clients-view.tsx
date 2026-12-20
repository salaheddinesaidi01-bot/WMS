"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  Eye,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
} from "lucide-react";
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
import { deleteClient } from "@/lib/actions/parties";
import { downloadCsv } from "@/lib/csv";
import type { ClientListItemDTO } from "@/lib/types/erp";
import { formatCurrency } from "@/lib/utils";
import { PartyFormDialog } from "./party-form-dialog";

interface ClientsViewProps {
  clients: ClientListItemDTO[];
  currency: string;
}

export function ClientsView({ clients, currency }: ClientsViewProps) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [onlyDebtors, setOnlyDebtors] = React.useState(false);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ClientListItemDTO | null>(null);
  const [deleting, setDeleting] = React.useState<ClientListItemDTO | null>(null);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (onlyDebtors && c.totalDebt <= 0.009) return false;
      if (q) {
        const hay = [c.name, c.phone, c.email, c.address, c.nif, c.rc]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [clients, search, onlyDebtors]);

  const totalReceivables = React.useMemo(
    () => clients.reduce((sum, c) => sum + c.totalDebt, 0),
    [clients]
  );

  const hasActiveFilters = search.trim() !== "" || onlyDebtors;

  function handleExportCsv() {
    downloadCsv(
      `clients-creances-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Client",
        "Téléphone",
        "Email",
        "Adresse",
        "RC",
        "NIF",
        "NIS",
        "AI",
        `CA validé (${currency})`,
        `Dettes en cours (${currency})`,
      ],
      filtered.map((c) => [
        c.name,
        c.phone,
        c.email,
        c.address,
        c.rc,
        c.nif,
        c.nis,
        c.ai,
        c.totalBilled.toFixed(2),
        c.totalDebt.toFixed(2),
      ])
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title="Clients & Créances"
        description={`${clients.length} client(s) · Total des dettes en cours : ${formatCurrency(totalReceivables, currency)}`}
        actions={
          <>
            <Button
              variant="outline"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
            >
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Nouveau client
            </Button>
          </>
        }
      />

      <div className="flex-1 space-y-4 p-6">
        <Card>
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Rechercher par nom, téléphone, NIF…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant={onlyDebtors ? "default" : "outline"}
                size="sm"
                onClick={() => setOnlyDebtors((v) => !v)}
              >
                Avec dette en cours uniquement
              </Button>
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setOnlyDebtors(false);
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Réinitialiser
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          {filtered.length === 0 ? (
            <CardContent className="flex flex-col items-center justify-center py-14 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Users className="h-6 w-6" />
              </div>
              <p className="text-sm font-medium text-foreground">
                {clients.length === 0
                  ? "Aucun client enregistré"
                  : "Aucun client ne correspond aux filtres"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Ajoutez vos clients pour établir des BL, factures et suivre les
                créances.
              </p>
            </CardContent>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Client</TableHead>
                  <TableHead>Téléphone</TableHead>
                  <TableHead>Identifiants fiscaux</TableHead>
                  <TableHead className="text-right">CA validé</TableHead>
                  <TableHead className="text-right">Dettes en cours</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((client) => (
                  <TableRow key={client.id}>
                    <TableCell>
                      <Link
                        href={`/clients/${client.id}`}
                        className="font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {client.name}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        {client.documentCount} document(s)
                        {client.address ? ` · ${client.address}` : ""}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {client.phone || "—"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {client.nif ? <div>NIF : {client.nif}</div> : null}
                      {client.rc ? <div>RC : {client.rc}</div> : null}
                      {!client.nif && !client.rc ? "—" : null}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums text-muted-foreground">
                      {formatCurrency(client.totalBilled, currency)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">
                      {client.totalDebt > 0.009 ? (
                        <div className="inline-flex flex-col items-end">
                          <span className="font-semibold text-red-700">
                            {formatCurrency(client.totalDebt, currency)}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {client.unpaidDocumentCount} impayé(s)
                          </span>
                        </div>
                      ) : (
                        <Badge variant="success">À jour</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-primary"
                          title="Voir la fiche client et les dettes"
                          asChild
                        >
                          <Link href={`/clients/${client.id}`}>
                            <Eye className="h-4 w-4" />
                          </Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title="Modifier"
                          onClick={() => {
                            setEditing(client);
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
                          onClick={() => setDeleting(client)}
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
        kind="client"
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        party={editing}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Supprimer ce client ?"
        description={
          deleting
            ? `Voulez-vous supprimer « ${deleting.name} » ? La suppression est impossible si des documents lui sont associés.`
            : ""
        }
        onConfirm={async () => {
          if (!deleting) return { ok: false, error: "Aucun client." };
          const res = await deleteClient(deleting.id);
          if (res.ok) router.refresh();
          return res;
        }}
      />
    </div>
  );
}
