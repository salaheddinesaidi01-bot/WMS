import type {
  DocumentStatus,
  DocumentType,
  PaymentMethod,
  PaymentStatus,
} from "@prisma/client";

export interface PartyDTO {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  rc: string;
  nif: string;
  nis: string;
  ai: string;
  createdAt: string;
}

export interface ClientListItemDTO extends PartyDTO {
  documentCount: number;
  unpaidDocumentCount: number;
  totalBilled: number;
  totalDebt: number;
}

export interface SupplierListItemDTO extends PartyDTO {
  movementCount: number;
}

export interface DocumentItemDTO {
  id: string;
  productId: string;
  productSku: string;
  productUnit: string;
  designation: string;
  quantity: number;
  unitPrice: number;
  totalLine: number;
}

export interface PaymentDTO {
  id: string;
  documentId: string;
  documentNumber?: string;
  amount: number;
  method: PaymentMethod;
  date: string;
  note: string | null;
  createdAt: string;
}

export interface DocumentListItemDTO {
  id: string;
  type: DocumentType;
  number: string;
  status: DocumentStatus;
  paymentStatus: PaymentStatus;
  date: string;
  subtotalHT: number;
  vatRate: number;
  vatAmount: number;
  totalTTC: number;
  amountPaid: number;
  remainingAmount: number;
  stockDeducted: boolean;
  clientId: string;
  clientName: string;
  sourceBlId: string | null;
  sourceBlNumber: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  itemCount: number;
}

export interface DocumentDetailDTO extends DocumentListItemDTO {
  notes: string | null;
  client: PartyDTO;
  items: DocumentItemDTO[];
  payments: PaymentDTO[];
}

export interface ClientDetailDTO extends ClientListItemDTO {
  documents: DocumentListItemDTO[];
  payments: PaymentDTO[];
}

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  BL: "Bon de livraison",
  INVOICE: "Facture",
};

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  DRAFT: "Brouillon",
  VALIDATED: "Validé",
  CANCELLED: "Annulé",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  UNPAID: "Impayé",
  PARTIAL: "Partiel",
  PAID: "Payé",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Espèces",
  CHECK: "Chèque",
  TRANSFER: "Virement",
  OTHER: "Autre",
};

/**
 * Un document compte dans les créances clients uniquement s'il est VALIDATED
 * et qu'il ne s'agit pas d'un BL déjà converti en Facture (évite tout doublon de dette).
 */
export function countsTowardClientDebt(doc: {
  type: DocumentType;
  status: DocumentStatus;
  invoiceId: string | null;
}): boolean {
  if (doc.status !== "VALIDATED") return false;
  if (doc.type === "BL" && doc.invoiceId !== null) return false;
  return true;
}
