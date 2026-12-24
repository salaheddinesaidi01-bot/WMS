"use client";

import React, { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Printer,
  Search,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import {
  payAllDueSalaries,
  recordEmployeeAbsence,
  recordSalaryPayment,
  saveEmployee,
  toggleEmployeeActive,
} from "@/lib/actions/personnel";
import { showErpToast } from "@/components/ui/erp-toast";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type { EmployeeDTO, SalaryPaymentDTO } from "@/lib/queries/personnel";

interface PersonnelViewProps {
  currentMonthKey: string;
  employees: EmployeeDTO[];
  payments: SalaryPaymentDTO[];
  currency: string;
  companyName?: string;
}

const ROLE_SUGGESTIONS = [
  "Confirmatrice",
  "Préparateur de commandes",
  "Livreur",
  "Caissier",
  "Gestionnaire de stock",
  "Responsable achats",
  "Gérant",
];

export function PersonnelView({
  currentMonthKey,
  employees,
  payments,
  currency,
  companyName = "Mon Entreprise",
}: PersonnelViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [subTab, setSubTab] = useState<"EMPLOYEES" | "PAYMENTS">("EMPLOYEES");
  const [search, setSearch] = useState("");

  // Employee modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmpId, setEditingEmpId] = useState<string | undefined>(undefined);
  const [fullName, setFullName] = useState("");
  const [roleTitle, setRoleTitle] = useState("Confirmatrice");
  const [phone, setPhone] = useState("");
  const [payFrequency, setPayFrequency] = useState<"Mensuel" | "Hebdomadaire" | "Quotidien">("Mensuel");
  const [monthlySalary, setMonthlySalary] = useState("35000");
  const [notes, setNotes] = useState("");

  // Payment modal
  const [payEmp, setPayEmp] = useState<EmployeeDTO | null>(null);
  const [payKind, setPayKind] = useState<"Salaire" | "Avance" | "Prime">("Salaire");
  const [payAmount, setPayAmount] = useState("");
  const [payAccount, setPayAccount] = useState("Espèces");
  const [payNote, setPayNote] = useState("");
  const [absenceDays, setAbsenceDays] = useState("0");
  const [bonusAmount, setBonusAmount] = useState("0");
  const [batchAccount, setBatchAccount] = useState("Espèces");

  // Absence modal
  const [absEmp, setAbsEmp] = useState<EmployeeDTO | null>(null);
  const [absModalDays, setAbsModalDays] = useState("1");
  const [absModalDate, setAbsModalDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [absModalNote, setAbsModalNote] = useState("");

  const dueEmployees = useMemo(
    () => employees.filter((e) => e.isDue && e.dueNow > 0),
    [employees]
  );

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.roleTitle.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q)
      );
    });
  }, [employees, search]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (!q) return true;
      return (
        p.employeeName.toLowerCase().includes(q) ||
        p.roleTitle.toLowerCase().includes(q) ||
        p.kind.toLowerCase().includes(q)
      );
    });
  }, [payments, search]);

  const kpis = useMemo(() => {
    const active = employees.filter((e) => e.isActive);
    const totalPayroll = active.reduce((s, e) => s + e.monthlySalary, 0);
    const paidThisMonth = active.reduce((s, e) => s + e.paidThisMonth, 0);
    const remainingDueNow = active.reduce((s, e) => s + e.dueNow, 0);
    return {
      activeCount: active.length,
      totalPayroll,
      paidThisMonth,
      remainingThisMonth: remainingDueNow,
    };
  }, [employees]);

  function handlePayAllDue() {
    if (dueEmployees.length === 0) return;
    startTransition(async () => {
      const res = await payAllDueSalaries({
        account: batchAccount,
        items: dueEmployees.map((e) => ({ employeeId: e.id, amount: e.dueNow })),
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur de règlement.");
        return;
      }
      showErpToast(
        "ok",
        `${res.data?.count ?? dueEmployees.length} paie(s) réglée(s) et ajoutée(s) aux Charges !`
      );
      router.refresh();
    });
  }

  function openEmployeeModal(e?: EmployeeDTO) {
    if (e) {
      setEditingEmpId(e.id);
      setFullName(e.fullName);
      setRoleTitle(e.roleTitle);
      setPhone(e.phone);
      setPayFrequency(
        (e.payFrequency as "Mensuel" | "Hebdomadaire" | "Quotidien") || "Mensuel"
      );
      setMonthlySalary(String(e.monthlySalary));
      setNotes(e.notes ?? "");
    } else {
      setEditingEmpId(undefined);
      setFullName("");
      setRoleTitle("Confirmatrice");
      setPhone("");
      setPayFrequency("Mensuel");
      setMonthlySalary("35000");
      setNotes("");
    }
    setEmpModalOpen(true);
  }

  function handleSaveEmployee(ev: React.FormEvent) {
    ev.preventDefault();
    startTransition(async () => {
      const res = await saveEmployee({
        id: editingEmpId,
        fullName,
        roleTitle,
        phone,
        payFrequency,
        monthlySalary: Number(monthlySalary) || 0,
        notes,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur.");
        return;
      }
      setEmpModalOpen(false);
      showErpToast(
        "ok",
        editingEmpId ? "Fiche employé mise à jour !" : "Employé ajouté !"
      );
      router.refresh();
    });
  }

  function getSalaryBreakdown(
    e: EmployeeDTO,
    absDays: number,
    bonus: number
  ) {
    const baseSalary = e.monthlySalary;
    const recordedAbsenceDays = e.pendingAbsenceDays;
    const recordedAbsenceDeduction = e.pendingAbsenceDeduction;
    const baseBeforeAdjust =
      e.dueNow > 0
        ? e.dueNow
        : Math.max(0, baseSalary - e.debtToDeduct - e.advancesThisMonth - recordedAbsenceDeduction);
    const advancesAndDebt = Math.max(0, baseSalary - recordedAbsenceDeduction - baseBeforeAdjust);
    const dailyRate =
      e.payFrequency === "Quotidien"
        ? baseSalary
        : e.payFrequency === "Hebdomadaire"
        ? Math.round(baseSalary / 6)
        : Math.round(baseSalary / 30);
    const absenceDeduction = Math.max(0, Math.round((Number(absDays) || 0) * dailyRate));
    const bonusVal = Math.max(0, Number(bonus) || 0);
    const netToPay = Math.max(0, baseBeforeAdjust - absenceDeduction + bonusVal);
    return {
      baseSalary,
      advancesAndDebt,
      recordedAbsenceDays,
      recordedAbsenceDeduction,
      dailyRate,
      absenceDeduction,
      bonusVal,
      netToPay,
    };
  }

  function openAbsenceModal(e: EmployeeDTO) {
    setAbsEmp(e);
    setAbsModalDays("1");
    setAbsModalDate(new Date().toISOString().slice(0, 10));
    setAbsModalNote("");
  }

  function handleRecordAbsence(ev: React.FormEvent) {
    ev.preventDefault();
    if (!absEmp) return;
    startTransition(async () => {
      const res = await recordEmployeeAbsence({
        employeeId: absEmp.id,
        days: Number(absModalDays) || 1,
        absenceDate: absModalDate,
        note: absModalNote,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur.");
        return;
      }
      setAbsEmp(null);
      showErpToast("ok", `Absence (${absModalDays}j) enregistrée pour ${absEmp.fullName} !`);
      router.refresh();
    });
  }

  function openPayModal(
    e: EmployeeDTO,
    defaultKind: "Salaire" | "Avance" | "Prime" = "Salaire"
  ) {
    setPayEmp(e);
    setPayKind(defaultKind);
    setAbsenceDays("0");
    setBonusAmount("0");
    if (defaultKind === "Avance") {
      setPayAmount("5000");
    } else if (defaultKind === "Prime") {
      setPayAmount("3000");
    } else {
      const bd = getSalaryBreakdown(e, 0, 0);
      setPayAmount(String(bd.netToPay));
    }
    setPayAccount("Espèces");
    setPayNote("");
  }

  function handlePay(ev: React.FormEvent) {
    ev.preventDefault();
    if (!payEmp) return;
    const absNum = Math.max(0, Number(absenceDays) || 0);
    const bonusNum = Math.max(0, Number(bonusAmount) || 0);
    let finalNote = payNote.trim();
    if (payKind === "Salaire") {
      const bd = getSalaryBreakdown(payEmp, absNum, bonusNum);
      const parts: string[] = [];
      if (bd.advancesAndDebt > 0) parts.push(`Avances/Dette déduites: -${bd.advancesAndDebt} ${currency}`);
      if (bd.recordedAbsenceDays > 0) parts.push(`Absences mois: ${bd.recordedAbsenceDays}j (-${bd.recordedAbsenceDeduction} ${currency})`);
      if (absNum > 0) parts.push(`Absences supp.: ${absNum}j (-${bd.absenceDeduction} ${currency})`);
      if (bonusNum > 0) parts.push(`Prime: +${bonusNum} ${currency}`);
      if (parts.length > 0) {
        finalNote = finalNote ? `${finalNote} · ${parts.join(" · ")}` : parts.join(" · ");
      }
    }
    startTransition(async () => {
      const res = await recordSalaryPayment({
        employeeId: payEmp.id,
        kind: payKind,
        amount: Number(payAmount) || 0,
        account: payAccount,
        note: finalNote,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur de paiement.");
        return;
      }
      setPayEmp(null);
      showErpToast("ok", `${payKind} versé à ${payEmp.fullName} (ajouté en Finance) !`);
      router.refresh();
    });
  }

  function printSalaryReceipt(p: SalaryPaymentDTO) {
    const win = window.open("", "_blank", "width=720,height=780");
    if (!win) {
      showErpToast("err", "Veuillez autoriser les fenêtres pop-up pour imprimer le reçu.");
      return;
    }
    const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>Reçu de paiement — ${p.employeeName}</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 32px; color: #0f172a; }
    .box { max-width: 620px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 10px; padding: 24px; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
    .title { font-size: 18px; font-weight: 700; }
    .sub { font-size: 12px; color: #475569; }
    .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px dashed #e2e8f0; font-size: 14px; }
    .total { font-size: 18px; font-weight: 700; background: #f8fafc; padding: 12px; border-radius: 8px; margin-top: 14px; display: flex; justify-content: space-between; }
    .sigs { display: flex; justify-content: space-between; margin-top: 40px; font-size: 12px; color: #475569; }
    .sig-box { width: 42%; border-top: 1px solid #94a3b8; padding-top: 8px; text-align: center; }
    @media print { body { padding: 0; } .box { border: none; } }
  </style>
</head>
<body>
  <div class="box">
    <div class="header">
      <div>
        <div class="title">${companyName}</div>
        <div class="sub">REÇU DE PAIEMENT PERSONNEL</div>
      </div>
      <div style="text-align:right">
        <div style="font-size:13px;font-weight:600">${p.kind.toUpperCase()}</div>
        <div class="sub">${formatDateTime(p.paidAt)}</div>
      </div>
    </div>
    <div class="row"><span>Employé</span><strong>${p.employeeName}</strong></div>
    <div class="row"><span>Poste</span><span>${p.roleTitle}</span></div>
    <div class="row"><span>Type de versement</span><span>${p.kind}</span></div>
    <div class="row"><span>Mode / Compte</span><span>${p.account}</span></div>
    ${p.note ? `<div class="row"><span>Détail / Note</span><span>${p.note}</span></div>` : ""}
    <div class="total"><span>MONTANT VERSÉ</span><span>${formatCurrency(p.amount, currency)}</span></div>
    <div class="sigs">
      <div class="sig-box">Signature du gérant</div>
      <div class="sig-box">Signature de l'employé</div>
    </div>
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  function handleToggleActive(e: EmployeeDTO) {
    startTransition(async () => {
      const res = await toggleEmployeeActive(e.id, !e.isActive);
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur.");
        return;
      }
      showErpToast("ok", e.isActive ? `${e.fullName} désactivé.` : `${e.fullName} réactivé.`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Gestion du personnel
          </h1>
          <p className="text-sm text-muted-foreground">
            Employés, salaires mensuels, avances et synchronisation automatique avec les charges en Finance ({currentMonthKey}).
          </p>
        </div>
        <button
          type="button"
          onClick={() => openEmployeeModal()}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          Nouvel employé
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Employés actifs</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {kpis.activeCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Masse salariale mensuelle
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {formatCurrency(kpis.totalPayroll, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Versé ce mois ({currentMonthKey})
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-600">
            {formatCurrency(kpis.paidThisMonth, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            À régler aujourd&apos;hui
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-amber-600">
            {formatCurrency(kpis.remainingThisMonth, currency)}
          </p>
        </div>
      </div>

      {/* Option A : Paies à régler aujourd'hui */}
      {dueEmployees.length > 0 ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <h2 className="text-sm font-bold text-amber-950">
                  Paies à régler aujourd&apos;hui ({dueEmployees.length}) —{" "}
                  <span className="font-mono">
                    {formatCurrency(kpis.remainingThisMonth, currency)}
                  </span>
                </h2>
                <p className="text-xs text-amber-800">
                  Échéances arrivées à terme (fin de journée / semaine / mois), avances déjà déduites automatiquement.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={batchAccount}
                onChange={(e) => setBatchAccount(e.target.value)}
                className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-medium text-foreground"
              >
                <option value="Espèces">Espèces</option>
                <option value="CCP / BaridiMob">CCP / BaridiMob</option>
                <option value="Banque">Banque</option>
              </select>
              <button
                type="button"
                disabled={isPending}
                onClick={handlePayAllDue}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Tout régler ({formatCurrency(kpis.remainingThisMonth, currency)})
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {dueEmployees.map((e) => (
              <div
                key={e.id}
                className="flex items-center justify-between rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-foreground">{e.fullName}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {e.payFrequency} · {e.dueStatusLabel}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-amber-700">
                    {formatCurrency(e.dueNow, currency)}
                  </span>
                  <button
                    type="button"
                    onClick={() => openPayModal(e, "Salaire")}
                    className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
                  >
                    Payer
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            Aucune paie à échéance pour le moment — les salaires <strong>Mensuels</strong> apparaissent en fin de mois, <strong>Hebdomadaires</strong> le jeudi et <strong>Quotidiens</strong> à 17h00.
          </span>
        </div>
      )}

      {/* Onglets & Recherche */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <div className="inline-flex w-fit rounded-lg border border-border bg-muted/30 p-1 text-xs">
          <button
            type="button"
            onClick={() => setSubTab("EMPLOYEES")}
            className={`rounded-md px-3 py-1.5 font-medium ${
              subTab === "EMPLOYEES"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Employés ({employees.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("PAYMENTS")}
            className={`rounded-md px-3 py-1.5 font-medium ${
              subTab === "PAYMENTS"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Versements salaires &amp; avances ({payments.length})
          </button>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher employé, poste, téléphone..."
            className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground"
          />
        </div>
      </div>

      {subTab === "EMPLOYEES" ? (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Employé &amp; Poste</th>
                  <th className="px-4 py-3 font-semibold">Téléphone</th>
                  <th className="px-4 py-3 text-right font-semibold">Salaire &amp; Fréquence</th>
                  <th className="px-4 py-3 text-right font-semibold">Avances ce mois</th>
                  <th className="px-4 py-3 text-right font-semibold">Versé ce mois</th>
                  <th className="px-4 py-3 text-right font-semibold">Reste à régler</th>
                  <th className="px-4 py-3 font-semibold">Statut</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                      <UserCheck className="mx-auto mb-2 h-8 w-8 opacity-40" />
                      Aucun employé enregistré. Cliquez sur « + Nouvel employé ».
                    </td>
                  </tr>
                ) : (
                  filteredEmployees.map((e) => {
                    const freqLabel =
                      e.payFrequency === "Quotidien"
                        ? "/ jour"
                        : e.payFrequency === "Hebdomadaire"
                        ? "/ sem."
                        : "/ mois";
                    return (
                    <tr key={e.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">{e.fullName}</div>
                        <div className="text-xs text-muted-foreground">{e.roleTitle}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {e.phone || "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="font-mono font-semibold text-foreground">
                          {formatCurrency(e.monthlySalary, currency)}{" "}
                          <span className="text-[11px] font-normal text-muted-foreground">
                            {freqLabel}
                          </span>
                        </div>
                        <span className="inline-block rounded border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {e.payFrequency || "Mensuel"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="font-mono text-xs font-medium text-rose-600">
                          {e.advancesThisMonth > 0
                            ? formatCurrency(e.advancesThisMonth, currency)
                            : "—"}
                        </div>
                        {e.debtToDeduct > 0 && (
                          <div className="mt-0.5 inline-block rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                            Dette: {formatCurrency(e.debtToDeduct, currency)} (prochaine paie)
                          </div>
                        )}
                        {e.pendingAbsenceDays > 0 && (
                          <div className="mt-0.5 inline-block rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            Absences: {e.pendingAbsenceDays}j (-{formatCurrency(e.pendingAbsenceDeduction, currency)})
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-600">
                        {formatCurrency(e.paidThisMonth, currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {e.isSettled ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            {e.dueStatusLabel}
                          </span>
                        ) : (
                          <>
                            <div
                              className={`font-mono font-semibold ${
                                e.isDue ? "text-amber-600" : "text-muted-foreground"
                              }`}
                            >
                              {formatCurrency(e.dueNow, currency)}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              {e.dueStatusLabel}
                            </div>
                          </>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(e)}
                          className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                            e.isActive
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-slate-200 bg-slate-100 text-slate-600"
                          }`}
                        >
                          {e.isActive ? "Actif" : "Inactif"}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        {e.isSettled ? (
                          <span
                            title="Salaire déjà réglé pour cette période (double paiement bloqué)"
                            className="inline-flex cursor-not-allowed items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Payé
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openPayModal(e, "Salaire")}
                            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            Payer
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openPayModal(e, "Avance")}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-100"
                        >
                          Avance
                        </button>
                        <button
                          type="button"
                          onClick={() => openAbsenceModal(e)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Absence
                        </button>
                        <button
                          type="button"
                          onClick={() => openEmployeeModal(e)}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                        >
                          <Pencil className="h-3 w-3" />
                          Modifier
                        </button>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date &amp; Heure</th>
                  <th className="px-4 py-3 font-semibold">Employé</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Compte</th>
                  <th className="px-4 py-3 font-semibold">Note</th>
                  <th className="px-4 py-3 text-right font-semibold">Montant</th>
                  <th className="px-4 py-3 text-right font-semibold">Reçu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                      Aucun versement enregistré.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(p.paidAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{p.employeeName}</div>
                        <div className="text-xs text-muted-foreground">{p.roleTitle}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs font-medium">
                          {p.kind}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{p.account}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {p.note ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-rose-600">
                        -{formatCurrency(p.amount, currency)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => printSalaryReceipt(p)}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                        >
                          <Printer className="h-3 w-3" />
                          Reçu
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Ajouter / Modifier Employé */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                {editingEmpId ? "Modifier l'employé" : "Nouvel employé"}
              </h2>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEmployee} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Nom complet *
                  </label>
                  <input
                    required
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ex: Amira Benali"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Poste / Rôle *
                  </label>
                  <input
                    required
                    list="role-suggestions"
                    type="text"
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                  <datalist id="role-suggestions">
                    {ROLE_SUGGESTIONS.map((r) => (
                      <option key={r} value={r} />
                    ))}
                  </datalist>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Téléphone
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0550 00 00 00"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Fréquence de paie *
                  </label>
                  <select
                    value={payFrequency}
                    onChange={(e) =>
                      setPayFrequency(
                        e.target.value as "Mensuel" | "Hebdomadaire" | "Quotidien"
                      )
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    <option value="Mensuel">Mensuel</option>
                    <option value="Hebdomadaire">Hebdomadaire</option>
                    <option value="Quotidien">Quotidien</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    {payFrequency === "Quotidien"
                      ? `Salaire quotidien (${currency}) *`
                      : payFrequency === "Hebdomadaire"
                      ? `Salaire hebdomadaire (${currency}) *`
                      : `Salaire mensuel (${currency}) *`}
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={monthlySalary}
                    onChange={(e) => setMonthlySalary(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Horaires, commission, remarque..."
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
                >
                  {isPending ? "Enregistrement..." : "Enregistrer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Payer Salaire / Avance */}
      {payEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                Verser à {payEmp.fullName}
              </h2>
              <button
                type="button"
                onClick={() => setPayEmp(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Ce versement sera automatiquement enregistré en <strong>Charge (Salaires &amp; Personnel)</strong> dans Gestion financière.
              {payEmp.isSettled && (
                <span className="mt-1 block text-amber-700 font-medium">
                  Le salaire de cette période est déjà réglé. Une <strong>Avance</strong> sera enregistrée comme dette employé et déduite du prochain paiement.
                </span>
              )}
            </p>
            <form onSubmit={handlePay} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Type
                  </label>
                  <select
                    value={payKind}
                    onChange={(e) => {
                      const k = e.target.value as "Salaire" | "Avance" | "Prime";
                      setPayKind(k);
                      if (k === "Avance") setPayAmount("5000");
                      else if (k === "Prime") setPayAmount("3000");
                      else {
                        const bd = getSalaryBreakdown(
                          payEmp,
                          Number(absenceDays) || 0,
                          Number(bonusAmount) || 0
                        );
                        setPayAmount(String(bd.netToPay));
                      }
                    }}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    <option value="Salaire" disabled={payEmp.isSettled}>
                      {payEmp.isSettled ? "Salaire (déjà réglé)" : "Salaire"}
                    </option>
                    <option value="Avance">Avance</option>
                    <option value="Prime">Prime</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Compte
                  </label>
                  <select
                    value={payAccount}
                    onChange={(e) => setPayAccount(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    <option value="Espèces">Espèces</option>
                    <option value="CCP / BaridiMob">CCP / BaridiMob</option>
                    <option value="Banque">Banque</option>
                  </select>
                </div>
              </div>
              {payKind === "Salaire" && (() => {
                const bd = getSalaryBreakdown(
                  payEmp,
                  Number(absenceDays) || 0,
                  Number(bonusAmount) || 0
                );
                return (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-foreground">
                          Jours d&apos;absence
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={absenceDays}
                          onChange={(e) => {
                            setAbsenceDays(e.target.value);
                            const nextBd = getSalaryBreakdown(
                              payEmp,
                              Number(e.target.value) || 0,
                              Number(bonusAmount) || 0
                            );
                            setPayAmount(String(nextBd.netToPay));
                          }}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-foreground">
                          Prime ajoutée ({currency})
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={bonusAmount}
                          onChange={(e) => {
                            setBonusAmount(e.target.value);
                            const nextBd = getSalaryBreakdown(
                              payEmp,
                              Number(absenceDays) || 0,
                              Number(e.target.value) || 0
                            );
                            setPayAmount(String(nextBd.netToPay));
                          }}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                        />
                      </div>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Salaire de base ({payEmp.payFrequency})</span>
                        <span className="font-mono font-medium">{formatCurrency(bd.baseSalary, currency)}</span>
                      </div>
                      {bd.advancesAndDebt > 0 && (
                        <div className="flex justify-between text-rose-600">
                          <span>− Avances / Dette reportée</span>
                          <span className="font-mono font-medium">-{formatCurrency(bd.advancesAndDebt, currency)}</span>
                        </div>
                      )}
                      {bd.recordedAbsenceDays > 0 && (
                        <div className="flex justify-between text-rose-600">
                          <span>− Absences enregistrées ({bd.recordedAbsenceDays}j)</span>
                          <span className="font-mono font-medium">-{formatCurrency(bd.recordedAbsenceDeduction, currency)}</span>
                        </div>
                      )}
                      {bd.absenceDeduction > 0 && (
                        <div className="flex justify-between text-rose-600">
                          <span>− Retenue absences ({absenceDays}j × {formatCurrency(bd.dailyRate, currency)})</span>
                          <span className="font-mono font-medium">-{formatCurrency(bd.absenceDeduction, currency)}</span>
                        </div>
                      )}
                      {bd.bonusVal > 0 && (
                        <div className="flex justify-between text-emerald-600">
                          <span>+ Prime</span>
                          <span className="font-mono font-medium">+{formatCurrency(bd.bonusVal, currency)}</span>
                        </div>
                      )}
                      <div className="flex justify-between border-t border-border pt-1.5 font-bold text-foreground">
                        <span>= Net à payer</span>
                        <span className="font-mono text-primary">{formatCurrency(bd.netToPay, currency)}</span>
                      </div>
                    </div>
                  </>
                );
              })()}
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Montant ({currency}) *
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Note
                </label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Ex: Salaire décembre..."
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayEmp(null)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                >
                  {isPending ? "Enregistrement..." : "Confirmer le versement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Marquer une absence */}
      {absEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                Marquer une absence — {absEmp.fullName}
              </h2>
              <button
                type="button"
                onClick={() => setAbsEmp(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Ces jours d&apos;absence seront mémorisés et <strong>déduits automatiquement</strong> lors du prochain paiement de salaire.
            </p>
            <form onSubmit={handleRecordAbsence} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Nombre de jours *
                  </label>
                  <input
                    required
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={absModalDays}
                    onChange={(e) => setAbsModalDays(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Date
                  </label>
                  <input
                    type="date"
                    value={absModalDate}
                    onChange={(e) => setAbsModalDate(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Motif / Note (optionnel)
                </label>
                <input
                  type="text"
                  value={absModalNote}
                  onChange={(e) => setAbsModalNote(e.target.value)}
                  placeholder="Ex: Absence non justifiée, congé..."
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAbsEmp(null)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                >
                  {isPending ? "Enregistrement..." : "Enregistrer l'absence"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
