import { PhasePlaceholder } from "@/components/layout/phase-placeholder";

export default function ConfirmationPage() {
  return (
    <PhasePlaceholder
      title="Centre d'appels & Confirmation"
      description="Traitement guidé par les confirmatrices avec verrous anti-conflit et suivi des tentatives."
      phase="Phase 2"
      plannedFeatures={[
        "Verrouillage exclusif d'une commande par l'agent actif (anti-collision)",
        "Enregistrement des tentatives d'appel (Confirmé, Ne répond pas, Occupé, Rappel)",
        "Suivi SLA et file prioritaire des rappels programmés",
      ]}
    />
  );
}
