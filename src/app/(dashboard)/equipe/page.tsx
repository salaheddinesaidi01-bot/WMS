import { PhasePlaceholder } from "@/components/layout/phase-placeholder";

export default function EquipePage() {
  return (
    <PhasePlaceholder
      title="Équipe, Rôles & Journal d'Audit"
      description="Gestion des accès (Admin, Confirmatrices, Préparateurs) et traçabilité complète."
      phase="Phase 4"
      plannedFeatures={[
        "Invitation et attribution des rôles par espace de travail",
        "Performance des confirmatrices (taux de confirmation & SLA)",
        "Journal d'audit complet avec auteur, date et snapshots avant/après",
      ]}
    />
  );
}
