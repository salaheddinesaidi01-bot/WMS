export type ErpProfitMode = "REAL" | "CASH";
export type ErpProfileKey = "SOLO" | "PME" | "PRODUCTION";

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
  { label: string; description: string; config: ErpModesConfig }
> = {
  SOLO: {
    label: "Micro-boutique / Solo",
    description: "Rapide et léger : sans fournisseur ni client obligatoire, sans champs fiscaux.",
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
  PME: {
    label: "PME complète (Grossiste / Vente)",
    description: "Destiné aux grossistes et négoce (achat-revente) : Clients, Fournisseurs, Personnel, Dettes, Avoirs, BL/Factures & Fiscal.",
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
    label: "PME de Production (MP)",
    description: "Achats MP, Produits finis (Gamme / Sur mesure), PMP, Chutes & Pertes, Tarifs Gros/Détail.",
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

export const DEFAULT_ERP_MODES: ErpModesConfig = ERP_PROFILES.PME.config;
