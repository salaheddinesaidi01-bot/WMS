export type ErpProfitMode = "REAL" | "CASH";
export type ErpProfileKey = "SOLO" | "PME";

export interface ErpModesConfig {
  requireSupplierOnPurchase: boolean;
  requireClientOnSale: boolean;
  showFiscalFields: boolean;
  profitMode: ErpProfitMode;
  enableClientsModule: boolean;
  enableSuppliersModule: boolean;
  enablePersonnelModule: boolean;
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
    },
  },
  PME: {
    label: "PME complète",
    description: "Tous les modules actifs : Clients, Fournisseurs, Personnel, Dettes, Avoirs & Fiscal.",
    config: {
      requireSupplierOnPurchase: false,
      requireClientOnSale: false,
      showFiscalFields: true,
      profitMode: "REAL",
      enableClientsModule: true,
      enableSuppliersModule: true,
      enablePersonnelModule: true,
    },
  },
};

export const DEFAULT_ERP_MODES: ErpModesConfig = ERP_PROFILES.PME.config;
