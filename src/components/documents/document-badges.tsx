import type {
  DocumentStatus,
  DocumentType,
  PaymentStatus,
} from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import {
  DOCUMENT_STATUS_LABELS,
  DOCUMENT_TYPE_LABELS,
  PAYMENT_STATUS_LABELS,
} from "@/lib/types/erp";

export function DocumentTypeBadge({ type }: { type: DocumentType }) {
  if (type === "INVOICE") {
    return (
      <Badge variant="outline" className="border-indigo-200 bg-indigo-50 text-indigo-700">
        {DOCUMENT_TYPE_LABELS.INVOICE}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-700">
      BL
    </Badge>
  );
}

export function DocumentStatusBadge({
  status,
  convertedInvoiceNumber,
}: {
  status: DocumentStatus;
  convertedInvoiceNumber?: string | null;
}) {
  if (convertedInvoiceNumber && status === "VALIDATED") {
    return (
      <Badge variant="outline" className="border-slate-300 bg-slate-100 text-slate-700">
        Converti ({convertedInvoiceNumber})
      </Badge>
    );
  }
  if (status === "VALIDATED") {
    return <Badge variant="success">{DOCUMENT_STATUS_LABELS.VALIDATED}</Badge>;
  }
  if (status === "CANCELLED") {
    return <Badge variant="destructive">{DOCUMENT_STATUS_LABELS.CANCELLED}</Badge>;
  }
  return <Badge variant="secondary">{DOCUMENT_STATUS_LABELS.DRAFT}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  if (status === "PAID") {
    return <Badge variant="success">{PAYMENT_STATUS_LABELS.PAID}</Badge>;
  }
  if (status === "PARTIAL") {
    return <Badge variant="warning">{PAYMENT_STATUS_LABELS.PARTIAL}</Badge>;
  }
  return (
    <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700">
      {PAYMENT_STATUS_LABELS.UNPAID}
    </Badge>
  );
}
