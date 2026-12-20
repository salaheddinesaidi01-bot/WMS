import type { Metadata } from "next";
import { getClients } from "@/lib/queries/parties";
import { getShellData } from "@/lib/queries/shell";
import { ClientsView } from "@/components/parties/clients-view";

export const metadata: Metadata = {
  title: "Clients",
};

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  const [clients, shell] = await Promise.all([getClients(), getShellData()]);
  return <ClientsView clients={clients} currency={shell.currency} />;
}
