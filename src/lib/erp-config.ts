export type ErpProfitMode = "REAL" | "CASH";
export type ErpProfileKey = "SOLO" | "RESELLER" | "PME" | "PRODUCTION";

export interface ErpModesConfig {
  requireSupplierOnPurchase: boolean;
  requireClientOnSale: boolean;
  showFiscalFields: boolean;
  profitMode: ErpProfitMode;
  enableClientsModule: boolean;
  enableSuppliersModule: boolean;
  enablePersonnelModule: boolean;
  enableProductionModule: boolean;
}

export const ERP_PROFILES: Record<
  ErpProfileKey,
  {
    label: string;
    shortLabel: string;
    badge: string;
    description: string;
    includes: string[];
    config: ErpModesConfig;
  }
> = {
  SOLO: {
    label: "Boutique / Détail",
    shortLabel: "Boutique / Solo",
    badge: "Simple & rapide",
    description:
      "Pour les petites boutiques et ventes directes au client final. Saisie rapide, bon de vente ticket, sans champs fiscaux obligatoires.",
    includes: ["Ventes & Caisse", "Achats & Stock", "Finance simple"],
    config: {
      requireSupplierOnPurchase: false,
      requireClientOnSale: false,
      showFiscalFields: false,
      profitMode: "REAL",
      enableClientsModule: false,
      enableSuppliersModule: false,
      enablePersonnelModule: false,
      enableProductionModule: false,
    },
  },
  RESELLER: {
    label: "Revendeur (Achat-Revente)",
    shortLabel: "Revendeur",
    badge: "Achats & Ventes",
    description:
      "Pour ceux qui font juste achat et revente avec suivi des stocks, consommables, marges réelles et dépenses. Clients et fournisseurs activables si besoin.",
    includes: ["Achats & Stock", "Consommables", "Ventes & Marges", "Fournisseurs"],
    config: {
      requireSupplierOnPurchase: false,
      requireClientOnSale: false,
      showFiscalFields: false,
      profitMode: "REAL",
      enableClientsModule: false,
      enableSuppliersModule: true,
      enablePersonnelModule: false,
      enableProductionModule: false,
    },
  },
  PME: {
    label: "Grossiste / Demi-gros (PME complète)",
    shortLabel: "Grossiste / PME",
    badge: "Négoce B2B",
    description:
      "Pour les grossistes et ventes en gros/demi-gros : suivi complet des clients, fournisseurs, dettes, créances, avoirs, BL/factures, champs fiscaux (RC/NIF/NIS/AI) et personnel.",
    includes: ["Clients & Retours", "Fournisseurs & Dettes", "Fiscal & Factures", "Personnel & Paie"],
    config: {
      requireSupplierOnPurchase: false,
      requireClientOnSale: false,
      showFiscalFields: true,
      profitMode: "REAL",
      enableClientsModule: true,
      enableSuppliersModule: true,
      enablePersonnelModule: true,
      enableProductionModule: false,
    },
  },
  PRODUCTION: {
    label: "PME de Production (MP & PF)",
    shortLabel: "Production (MP)",
    badge: "Atelier / Fabrication",
    description:
      "Pour les ateliers et producteurs : achats de matières premières (MP), produits finis (gamme & sur mesure), PMP, chutes/pertes en dépense, stock consommables et tarifs gros/demi-gros/détail.",
    includes: ["Achats MP", "Produits finis & PMP", "Stock Achats / MP", "Chutes → Dépense"],
    config: {
      requireSupplierOnPurchase: false,
      requireClientOnSale: false,
      showFiscalFields: true,
      profitMode: "REAL",
      enableClientsModule: true,
      enableSuppliersModule: true,
      enablePersonnelModule: true,
      enableProductionModule: true,
    },
  },
};

export const ERP_PROFILE_ORDER: ErpProfileKey[] = [
  "SOLO",
  "RESELLER",
  "PME",
  "PRODUCTION",
];

export const DEFAULT_ERP_MODES: ErpModesConfig = ERP_PROFILES.PME.config;
