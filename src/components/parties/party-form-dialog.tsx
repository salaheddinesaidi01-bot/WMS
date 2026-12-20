"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  createClient,
  createSupplier,
  updateClient,
  updateSupplier,
} from "@/lib/actions/parties";
import type { PartyDTO } from "@/lib/types/erp";

interface PartyFormDialogProps {
  kind: "client" | "supplier";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  party?: PartyDTO | null;
}

export function PartyFormDialog({
  kind,
  open,
  onOpenChange,
  party,
}: PartyFormDialogProps) {
  const router = useRouter();
  const isEditing = Boolean(party);
  const label = kind === "client" ? "client" : "fournisseur";

  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [rc, setRc] = React.useState("");
  const [nif, setNif] = React.useState("");
  const [nis, setNis] = React.useState("");
  const [ai, setAi] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setName(party?.name ?? "");
      setPhone(party?.phone ?? "");
      setEmail(party?.email ?? "");
      setAddress(party?.address ?? "");
      setRc(party?.rc ?? "");
      setNif(party?.nif ?? "");
      setNis(party?.nis ?? "");
      setAi(party?.ai ?? "");
      setError(null);
    }
  }, [open, party]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const payload = { name, phone, email, address, rc, nif, nis, ai };
      const res =
        kind === "client"
          ? party
            ? await updateClient(party.id, payload)
            : await createClient(payload)
          : party
            ? await updateSupplier(party.id, payload)
            : await createSupplier(payload);

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onOpenChange(false);
      router.refresh();
    } catch {
      setError(`Erreur lors de l'enregistrement du ${label}.`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? `Modifier le ${label}` : `Nouveau ${label}`}
          </DialogTitle>
          <DialogDescription>
            Coordonnées et identifiants fiscaux algériens (RC, NIF, NIS, AI).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="party-name">Raison sociale / Nom *</Label>
            <Input
              id="party-name"
              placeholder={
                kind === "client" ? "Ex : EURL Atlas Distribution" : "Ex : SARL Import Matériel"
              }
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="party-phone">Téléphone</Label>
              <Input
                id="party-phone"
                placeholder="Ex : 0550 00 00 00"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="party-email">Email</Label>
              <Input
                id="party-email"
                type="email"
                placeholder="contact@entreprise.dz"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="party-address">Adresse</Label>
            <Textarea
              id="party-address"
              rows={2}
              placeholder="Adresse complète, wilaya…"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>

          <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="party-rc">RC (Registre du Commerce)</Label>
              <Input
                id="party-rc"
                value={rc}
                onChange={(e) => setRc(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="party-nif">NIF</Label>
              <Input
                id="party-nif"
                value={nif}
                onChange={(e) => setNif(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="party-nis">NIS</Label>
              <Input
                id="party-nis"
                value={nis}
                onChange={(e) => setNis(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="party-ai">Article d&apos;Imposition (AI)</Label>
              <Input
                id="party-ai"
                value={ai}
                onChange={(e) => setAi(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Annuler
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isEditing ? "Enregistrer" : `Créer le ${label}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
