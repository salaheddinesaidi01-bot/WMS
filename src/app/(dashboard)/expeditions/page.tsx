import { PhasePlaceholder } from "@/components/layout/phase-placeholder";

export default function ExpeditionsPage() {
  return (
    <PhasePlaceholder
      title="Expéditions & Transporteurs Algérie"
      description="Création de colis en 1 clic, suivi Yalidine / ZR Express et gestion des retours."
      phase="Phase 3"
      plannedFeatures={[
        "Expédition en 1 clic vers Yalidine Express ou ZR Express",
        "Suivi des statuts (En transit, En livraison, Livré, Retourné)",
        "Réintégration automatique du stock en cas de retour colis",
      ]}
    />
  );
}
