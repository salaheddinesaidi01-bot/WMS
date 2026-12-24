import { PhasePlaceholder } from "@/components/layout/phase-placeholder";

export default function IntegrationsPage() {
  return (
    <PhasePlaceholder
      title="Intégrations Boutiques & Webhooks"
      description="Connectez Shopify, WooCommerce, YouCan, Google Sheets ou votre API personnalisée."
      phase="Phase 4"
      plannedFeatures={[
        "Endpoints Webhook sécurisés par clé secrète par boutique",
        "Synchronisation Google Sheets et import CSV/Excel",
        "Clés API Yalidine & ZR Express par espace de travail",
      ]}
    />
  );
}
