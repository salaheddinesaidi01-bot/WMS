"use client";

import React, { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import {
  deleteEmployeeLeave,
  payAllDueSalaries,
  recordEmployeeAbsence,
  recordSalaryPayment,
  reopenAttendanceDay,
  saveAttendanceDay,
  saveEmployee,
  saveEmployeeLeave,
  toggleEmployeeActive,
} from "@/lib/actions/personnel";
import { showErpToast } from "@/components/ui/erp-toast";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type {
  AttendanceDTO,
  EmployeeDTO,
  LeaveDTO,
  SalaryPaymentDTO,
} from "@/lib/queries/personnel";

interface PersonnelViewProps {
  currentMonthKey: string;
  employees: EmployeeDTO[];
  payments: SalaryPaymentDTO[];
  attendances: AttendanceDTO[];
  leaves: LeaveDTO[];
  currency: string;
  companyName?: string;
  companyAddress?: string;
  companyPhone?: string;
  companyRc?: string;
  companyNif?: string;
}

type HrSubTab =
  | "EMPLOYEES"
  | "PAYROLL"
  | "ATTENDANCE"
  | "LEAVES"
  | "DOCS"
  | "PAYMENTS";

type HrDocType = "BULLETIN" | "ATTESTATION" | "CERTIFICAT" | "CONGE";

const ROLE_SUGGESTIONS = [
  "Confirmatrice",
  "Préparateur de commandes",
  "Livreur",
  "Caissier",
  "Gestionnaire de stock",
  "Responsable achats",
  "Gérant",
];

function freqBadgeClass(freq: string): string {
  if (freq === "Quotidien") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (freq === "Hebdomadaire") {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  return "border-blue-200 bg-blue-50 text-blue-700";
}

function fmtShortDate(isoOrKey: string | null | undefined): string {
  if (!isoOrKey) return "—";
  const key = isoOrKey.slice(0, 10);
  const parts = key.split("-");
  if (parts.length !== 3) return isoOrKey;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function PersonnelView({
  currentMonthKey,
  employees,
  payments,
  attendances,
  leaves,
  currency,
  companyName = "Mon Entreprise",
  companyAddress = "",
  companyPhone = "",
  companyRc = "",
  companyNif = "",
}: PersonnelViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [subTab, setSubTab] = useState<HrSubTab>("EMPLOYEES");
  const [search, setSearch] = useState("");
  const [freqFilter, setFreqFilter] = useState<"ALL" | "Mensuel" | "Hebdomadaire" | "Quotidien">("ALL");

  // Employee modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmpId, setEditingEmpId] = useState<string | undefined>(undefined);
  const [fullName, setFullName] = useState("");
  const [roleTitle, setRoleTitle] = useState("Confirmatrice");
  const [phone, setPhone] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [payFrequency, setPayFrequency] = useState<"Mensuel" | "Hebdomadaire" | "Quotidien">("Mensuel");
  const [monthlySalary, setMonthlySalary] = useState("35000");
  const [dailyRate, setDailyRate] = useState("0");
  const [notes, setNotes] = useState("");

  // Employee profile modal
  const [ficheEmp, setFicheEmp] = useState<EmployeeDTO | null>(null);

  // Payment modal
  const [payEmp, setPayEmp] = useState<EmployeeDTO | null>(null);
  const [payKind, setPayKind] = useState<"Salaire" | "Avance" | "Prime">("Salaire");
  const [payAmount, setPayAmount] = useState("");
  const [payBaseSalary, setPayBaseSalary] = useState("");
  const [payAccount, setPayAccount] = useState("Espèces");
  const [payNote, setPayNote] = useState("");
  const [bonusAmount, setBonusAmount] = useState("0");
  const [batchAccount, setBatchAccount] = useState("Espèces");

  // Attendance tab
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [draftStatuses, setDraftStatuses] = useState<Record<string, "PRESENT" | "ABSENT">>({});

  // Leave / Absence modal
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveEmpId, setLeaveEmpId] = useState("");
  const [leaveType, setLeaveType] = useState<"Absence" | "Congé payé" | "Congé sans solde">("Congé payé");
  const [absDate, setAbsDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveStart, setLeaveStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveEnd, setLeaveEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveNote, setLeaveNote] = useState("");

  // HR Document modal
  const [docModal, setDocModal] = useState<{ emp: EmployeeDTO; docType: HrDocType } | null>(null);

  const dueEmployees = useMemo(
    () => employees.filter((e) => e.isDue && e.dueNow > 0),
    [employees]
  );

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (freqFilter !== "ALL" && e.payFrequency !== freqFilter) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.roleTitle.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q)
      );
    });
  }, [employees, search, freqFilter]);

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
      remainingDueNow,
      dueCount: dueEmployees.length,
    };
  }, [employees, dueEmployees]);

  // Attendance helpers for selected date
  const activeEmployees = useMemo(() => employees.filter((e) => e.isActive), [employees]);

  const leavesOnAttDate = useMemo(() => {
    const map = new Map<string, LeaveDTO>();
    for (const lv of leaves) {
      if (lv.startDate <= attDate && lv.endDate >= attDate) {
        map.set(lv.employeeId, lv);
      }
    }
    return map;
  }, [leaves, attDate]);

  const savedAttMapForDate = useMemo(() => {
    const map = new Map<string, AttendanceDTO>();
    for (const a of attendances) {
      if (a.dateKey === attDate) {
        map.set(a.employeeId, a);
      }
    }
    return map;
  }, [attendances, attDate]);

  const isAttDayValidated = useMemo(() => {
    if (savedAttMapForDate.size === 0) return false;
    return Array.from(savedAttMapForDate.values()).some((a) => a.validated);
  }, [savedAttMapForDate]);

  const attPresentEmployees = useMemo(
    () => activeEmployees.filter((e) => !leavesOnAttDate.has(e.id)),
    [activeEmployees, leavesOnAttDate]
  );

  function getEmpAttStatus(empId: string): "PRESENT" | "ABSENT" {
    if (draftStatuses[empId]) return draftStatuses[empId];
    const saved = savedAttMapForDate.get(empId);
    if (saved?.status === "ABSENT") return "ABSENT";
    return "PRESENT";
  }

  function openNewEmployee() {
    setEditingEmpId(undefined);
    setFullName("");
    setRoleTitle("Confirmatrice");
    setPhone("");
    setBirthDate("");
    setPayFrequency("Mensuel");
    setMonthlySalary("35000");
    setDailyRate("0");
    setNotes("");
    setEmpModalOpen(true);
  }

  function openEditEmployee(e: EmployeeDTO) {
    setEditingEmpId(e.id);
    setFullName(e.fullName);
    setRoleTitle(e.roleTitle);
    setPhone(e.phone);
    setBirthDate(e.birthDate ?? "");
    setPayFrequency(
      e.payFrequency === "Hebdomadaire" || e.payFrequency === "Quotidien"
        ? e.payFrequency
        : "Mensuel"
    );
    setMonthlySalary(String(e.monthlySalary));
    setDailyRate(String(e.dailyRate || 0));
    setNotes(e.notes ?? "");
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
        birthDate: birthDate || null,
        payFrequency,
        monthlySalary: payFrequency === "Quotidien" ? 0 : Number(monthlySalary) || 0,
        dailyRate: Number(dailyRate) || 0,
        notes,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur lors de l'enregistrement.");
        return;
      }
      setEmpModalOpen(false);
      showErpToast("ok", editingEmpId ? "Employé modifié." : "Employé ajouté.");
      router.refresh();
    });
  }

  function handleToggleActive(e: EmployeeDTO) {
    startTransition(async () => {
      const res = await toggleEmployeeActive(e.id, !e.isActive);
      if (!res.ok) {
        showErpToast("err", res.error ?? "Impossible de modifier le statut.");
        return;
      }
      showErpToast("ok", e.isActive ? "Employé désactivé." : "Employé réactivé.");
      router.refresh();
    });
  }

  function openPaymentModal(e: EmployeeDTO, defaultKind: "Salaire" | "Avance" | "Prime") {
    const rate =
      e.dailyRate > 0
        ? e.dailyRate
        : e.payFrequency === "Quotidien"
        ? e.monthlySalary
        : 0;
    const isPresenceCalc = e.dailyRate > 0 && (e.payFrequency === "Quotidien" || e.monthlySalary === 0);
    const computedBase = isPresenceCalc
      ? e.workedDaysThisMonth * rate
      : e.dueNow > 0
      ? e.dueNow
      : e.monthlySalary;

    setPayEmp(e);
    setPayKind(defaultKind);
    setPayBaseSalary(String(Math.round(computedBase)));
    setBonusAmount("0");
    setPayAmount(defaultKind === "Salaire" ? String(Math.round(computedBase)) : "");
    setPayAccount("Espèces");
    setPayNote("");
  }

  function handleRecordPayment(ev: React.FormEvent) {
    ev.preventDefault();
    if (!payEmp) return;
    const base = Math.max(0, Number(payBaseSalary) || 0);
    const bonus = Math.max(0, Number(bonusAmount) || 0);
    const finalAmount = payKind === "Salaire" ? base + bonus : Number(payAmount) || 0;
    if (finalAmount <= 0) {
      showErpToast("err", "Le montant doit être supérieur à 0.");
      return;
    }

    startTransition(async () => {
      const res = await recordSalaryPayment({
        employeeId: payEmp.id,
        kind: payKind,
        amount: finalAmount,
        account: payAccount,
        note:
          payKind === "Salaire" && bonus > 0
            ? `Base ${base} + Prime ${bonus}${payNote ? ` · ${payNote}` : ""}`
            : payNote,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur de paiement.");
        return;
      }
      const paidEmpRef = payEmp;
      setPayEmp(null);
      showErpToast("ok", `${payKind} enregistré (${formatCurrency(finalAmount, currency)}).`);
      if (payKind === "Salaire" && paidEmpRef.payFrequency === "Mensuel") {
        setDocModal({ emp: paidEmpRef, docType: "BULLETIN" });
      }
      router.refresh();
    });
  }

  function handleBatchPay() {
    if (dueEmployees.length === 0) return;
    startTransition(async () => {
      const res = await payAllDueSalaries({
        account: batchAccount,
        items: dueEmployees.map((e) => ({ employeeId: e.id, amount: e.dueNow })),
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur règlement groupé.");
        return;
      }
      if (!res.data) return;
      showErpToast(
        "ok",
        `${res.data.count} salaire(s) réglé(s) (${formatCurrency(res.data.total, currency)}).`
      );
      router.refresh();
    });
  }

  function handleValidateAttendance() {
    startTransition(async () => {
      const entries = attPresentEmployees.map((e) => ({
        employeeId: e.id,
        status: getEmpAttStatus(e.id),
      }));
      const res = await saveAttendanceDay({
        dateKey: attDate,
        entries,
        validate: true,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur lors de la validation.");
        return;
      }
      setDraftStatuses({});
      showErpToast("ok", `Journée du ${fmtShortDate(attDate)} validée.`);
      router.refresh();
    });
  }

  function handleReopenAttendance() {
    startTransition(async () => {
      const res = await reopenAttendanceDay(attDate);
      if (!res.ok) {
        showErpToast("err", res.error ?? "Impossible de rouvrir la journée.");
        return;
      }
      showErpToast("ok", "Journée rouverte pour modification.");
      router.refresh();
    });
  }

  function openLeaveModal(defaultType: "Absence" | "Congé payé" = "Congé payé", empId = "") {
    setLeaveEmpId(empId || activeEmployees[0]?.id || "");
    setLeaveType(defaultType);
    const today = new Date().toISOString().slice(0, 10);
    setAbsDate(today);
    setLeaveStart(today);
    setLeaveEnd(today);
    setLeaveNote("");
    setLeaveModalOpen(true);
  }

  function handleSaveLeaveOrAbsence(ev: React.FormEvent) {
    ev.preventDefault();
    if (!leaveEmpId) {
      showErpToast("err", "Sélectionnez un employé.");
      return;
    }
    startTransition(async () => {
      if (leaveType === "Absence") {
        const res = await recordEmployeeAbsence({
          employeeId: leaveEmpId,
          days: 1,
          absenceDate: absDate,
          note: leaveNote,
        });
        if (!res.ok) {
          showErpToast("err", res.error ?? "Erreur d'enregistrement.");
          return;
        }
        showErpToast("ok", "Absence enregistrée.");
      } else {
        const res = await saveEmployeeLeave({
          employeeId: leaveEmpId,
          leaveType,
          startDate: leaveStart,
          endDate: leaveEnd,
          note: leaveNote,
        });
        if (!res.ok) {
          showErpToast("err", res.error ?? "Erreur d'enregistrement du congé.");
          return;
        }
        showErpToast("ok", "Congé enregistré et synchronisé avec les présences.");
      }
      setLeaveModalOpen(false);
      router.refresh();
    });
  }

  function handleDeleteLeave(leaveId: string) {
    startTransition(async () => {
      const res = await deleteEmployeeLeave(leaveId);
      if (!res.ok) {
        showErpToast("err", res.error ?? "Suppression impossible.");
        return;
      }
      showErpToast("ok", "Congé supprimé.");
      router.refresh();
    });
  }

  const leaveRangeDays = useMemo(() => {
    const d1 = new Date(`${leaveStart}T00:00:00Z`).getTime();
    const d2 = new Date(`${leaveEnd}T00:00:00Z`).getTime();
    if (Number.isNaN(d1) || Number.isNaN(d2) || d2 < d1) return 0;
    return Math.round((d2 - d1) / 86_400_000) + 1;
  }, [leaveStart, leaveEnd]);

  const tabClass = (active: boolean) =>
    active
      ? "rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-sm"
      : "rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground";

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Personnel & RH
          </h1>
          <p className="text-xs text-muted-foreground">
            Période : {currentMonthKey} · Paie synchronisée avec les charges financières
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const date = new Date().toISOString().slice(0, 10);
              if (subTab === "PAYMENTS") {
                downloadCsv(
                  `versements-personnel-${date}.csv`,
                  ["Date", "Employé", "Poste", "Type", "Compte", "Montant", "Note"],
                  filteredPayments.map((p) => [
                    p.paidAt.slice(0, 10),
                    p.employeeName,
                    p.roleTitle,
                    p.kind,
                    p.account,
                    p.amount,
                    p.note ?? "",
                  ])
                );
              } else if (subTab === "LEAVES") {
                downloadCsv(
                  `conges-personnel-${date}.csv`,
                  ["Employé", "Type", "Début", "Fin", "Durée (jours)", "Note"],
                  leaves.map((l) => [
                    l.employeeName,
                    l.leaveType,
                    l.startDate,
                    l.endDate,
                    l.days,
                    l.note ?? "",
                  ])
                );
              } else if (subTab === "ATTENDANCE") {
                downloadCsv(
                  `presences-${attDate}.csv`,
                  ["Employé", "Poste", "Type de paie", "Statut"],
                  attPresentEmployees.map((e) => [
                    e.fullName,
                    e.roleTitle,
                    e.payFrequency,
                    getEmpAttStatus(e.id) === "ABSENT" ? "Absent" : "Présent",
                  ])
                );
              } else {
                downloadCsv(
                  `personnel-${subTab.toLowerCase()}-${date}.csv`,
                  ["Nom", "Poste", "Téléphone", "Date de naissance", "Type de paie", "Salaire fixe", "Tarif jour", "Jours travaillés", "Congés", "Absences", "Avances", "Versé ce mois", "Statut"],
                  filteredEmployees.map((e) => [
                    e.fullName,
                    e.roleTitle,
                    e.phone,
                    e.birthDate ?? "",
                    e.payFrequency,
                    e.monthlySalary,
                    e.dailyRate,
                    e.workedDaysThisMonth,
                    e.leaveDaysThisMonth,
                    e.absentDaysThisMonth,
                    e.advancesThisMonth,
                    e.paidThisMonth,
                    e.isSettled ? "Payé" : e.dueStatusLabel,
                  ])
                );
              }
              showErpToast("ok", "Export Excel téléchargé.");
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => openLeaveModal("Congé payé")}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"
          >
            <CalendarDays className="h-3.5 w-3.5" />
            + Congé / Absence
          </button>
          <button
            type="button"
            onClick={openNewEmployee}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Nouvel employé
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Employés actifs
          </p>
          <p className="mt-1 text-2xl font-bold text-foreground">{kpis.activeCount}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Masse salariale fixe
          </p>
          <p className="mt-1 text-2xl font-bold text-foreground tabular-nums">
            {formatCurrency(kpis.totalPayroll, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Versé ce mois
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-600 tabular-nums">
            {formatCurrency(kpis.paidThisMonth, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            À régler ({kpis.dueCount})
          </p>
          <p className="mt-1 text-2xl font-bold text-blue-600 tabular-nums">
            {formatCurrency(kpis.remainingDueNow, currency)}
          </p>
        </div>
      </div>

      {/* Navigation + search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-2">
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" onClick={() => setSubTab("EMPLOYEES")} className={tabClass(subTab === "EMPLOYEES")}>
            Employés
          </button>
          <button type="button" onClick={() => setSubTab("PAYROLL")} className={tabClass(subTab === "PAYROLL")}>
            Paie
          </button>
          <button type="button" onClick={() => setSubTab("ATTENDANCE")} className={tabClass(subTab === "ATTENDANCE")}>
            Présences
          </button>
          <button type="button" onClick={() => setSubTab("LEAVES")} className={tabClass(subTab === "LEAVES")}>
            Congés & Absences
          </button>
          <button type="button" onClick={() => setSubTab("DOCS")} className={tabClass(subTab === "DOCS")}>
            Documents RH
          </button>
          <button type="button" onClick={() => setSubTab("PAYMENTS")} className={tabClass(subTab === "PAYMENTS")}>
            Versements
          </button>
        </div>
        {(subTab === "EMPLOYEES" || subTab === "PAYROLL" || subTab === "PAYMENTS") && (
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher..."
              className="h-8 w-48 rounded-lg border border-border bg-background pl-8 pr-2.5 text-xs text-foreground"
            />
          </div>
        )}
      </div>

      {/* TAB: EMPLOYÉS */}
      {subTab === "EMPLOYEES" && (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Employé</th>
                  <th className="px-4 py-3">Type de paie</th>
                  <th className="px-4 py-3 text-right">Rémunération</th>
                  <th className="px-4 py-3 text-center">Présences (mois)</th>
                  <th className="px-4 py-3 text-right">Avances</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-xs text-muted-foreground">
                      Aucun employé enregistré.
                    </td>
                  </tr>
                ) : (
                  filteredEmployees.map((e) => (
                    <tr key={e.id} className={e.isActive ? "hover:bg-muted/30" : "opacity-55"}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-foreground">{e.fullName}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {e.roleTitle}{e.phone ? ` · ${e.phone}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${freqBadgeClass(e.payFrequency)}`}>
                          {e.payFrequency}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs">
                        {e.payFrequency === "Quotidien" || (e.monthlySalary === 0 && e.dailyRate > 0) ? (
                          <span className="font-semibold text-foreground">
                            {formatCurrency(e.dailyRate || e.monthlySalary, currency)} / jour
                          </span>
                        ) : e.monthlySalary > 0 ? (
                          <div>
                            <span className="font-semibold text-foreground">
                              {formatCurrency(e.monthlySalary, currency)}
                            </span>
                            {e.dailyRate > 0 && (
                              <p className="text-[10px] text-muted-foreground">
                                {formatCurrency(e.dailyRate, currency)} / j
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Variable</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center text-xs">
                        <span className="font-semibold text-emerald-600">{e.workedDaysThisMonth}j</span>
                        {e.leaveDaysThisMonth > 0 && (
                          <span className="ml-1.5 text-blue-600">+{e.leaveDaysThisMonth} congé</span>
                        )}
                        {e.absentDaysThisMonth > 0 && (
                          <span className="ml-1.5 font-semibold text-red-600">
                            {e.absentDaysThisMonth} abs.
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-xs tabular-nums">
                        {e.advancesThisMonth > 0 ? (
                          <span className="font-semibold text-amber-600">
                            {formatCurrency(e.advancesThisMonth, currency)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setFicheEmp(e)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] font-medium hover:bg-muted"
                          >
                            <UserCheck className="h-3 w-3" />
                            Fiche
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditEmployee(e)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] font-medium hover:bg-muted"
                          >
                            <Pencil className="h-3 w-3" />
                            Modifier
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleToggleActive(e)}
                            className="inline-flex h-7 items-center rounded-md border border-border bg-background px-2 text-[11px] text-muted-foreground hover:bg-muted"
                          >
                            {e.isActive ? "Désactiver" : "Activer"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: PAIE */}
      {subTab === "PAYROLL" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["ALL", "Mensuel", "Hebdomadaire", "Quotidien"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFreqFilter(f)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${
                    freqFilter === f
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {f === "ALL" ? "Tous" : f}
                </button>
              ))}
            </div>
            {dueEmployees.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={batchAccount}
                  onChange={(e) => setBatchAccount(e.target.value)}
                  className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs"
                >
                  <option value="Espèces">Espèces</option>
                  <option value="CCP / BaridiMob">CCP / BaridiMob</option>
                  <option value="Banque">Banque</option>
                </select>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleBatchPay}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Tout régler ({dueEmployees.length})
                </button>
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Employé</th>
                    <th className="px-4 py-3">Type de paie</th>
                    <th className="px-4 py-3 text-center">Jours travaillés</th>
                    <th className="px-4 py-3 text-right">Avances</th>
                    <th className="px-4 py-3 text-right">Net / Échéance</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredEmployees.filter((e) => e.isActive).map((e) => {
                    const rate = e.dailyRate > 0 ? e.dailyRate : e.payFrequency === "Quotidien" ? e.monthlySalary : 0;
                    const isPresenceCalc = e.dailyRate > 0 && (e.payFrequency === "Quotidien" || e.monthlySalary === 0);
                    const netDisplay = isPresenceCalc
                      ? e.workedDaysThisMonth * rate
                      : e.dueNow > 0
                      ? e.dueNow
                      : e.monthlySalary;

                    return (
                      <tr key={e.id} className="hover:bg-muted/30">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-foreground">{e.fullName}</p>
                          <p className="text-[11px] text-muted-foreground">{e.dueStatusLabel}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${freqBadgeClass(e.payFrequency)}`}>
                            {e.payFrequency}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center text-xs font-semibold text-foreground">
                          {e.workedDaysThisMonth} j
                        </td>
                        <td className="px-4 py-3 text-right text-xs tabular-nums">
                          {e.advancesThisMonth > 0 ? (
                            <span className="font-semibold text-amber-600">
                              {formatCurrency(e.advancesThisMonth, currency)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-xs font-bold tabular-nums text-foreground">
                          {formatCurrency(netDisplay, currency)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {e.isSettled ? (
                              <>
                                <span className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-semibold text-blue-700">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Payé
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setDocModal({ emp: e, docType: "BULLETIN" })}
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] font-medium hover:bg-muted"
                                >
                                  <FileText className="h-3 w-3" />
                                  Fiche
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openPaymentModal(e, "Salaire")}
                                  className="inline-flex h-7 items-center gap-1 rounded-md bg-blue-600 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                                >
                                  <Wallet className="h-3 w-3" />
                                  Payer
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openPaymentModal(e, "Avance")}
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 text-[11px] font-semibold text-amber-700 hover:bg-amber-100"
                                >
                                  Avance
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditEmployee(e)}
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] font-medium hover:bg-muted"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: PRÉSENCES */}
      {subTab === "ATTENDANCE" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="wms-att-date" className="text-xs font-semibold text-muted-foreground">
                  Date :
                </label>
                <div className="relative flex items-center">
                  <Calendar className="pointer-events-none absolute left-2.5 z-10 h-4 w-4 text-primary" />
                  <input
                    id="wms-att-date"
                    type="date"
                    value={attDate}
                    onClick={(e) => {
                      try {
                        e.currentTarget.showPicker();
                      } catch {}
                    }}
                    onChange={(e) => {
                      setAttDate(e.target.value);
                      setDraftStatuses({});
                    }}
                    className="h-9 cursor-pointer rounded-lg border border-border bg-background pl-8 pr-3 text-xs font-semibold text-foreground"
                  />
                </div>
              </div>
              {leavesOnAttDate.size > 0 && (
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
                  {leavesOnAttDate.size} en congé ce jour
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isAttDayValidated ? (
                <>
                  <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Journée validée
                  </span>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleReopenAttendance}
                    className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium hover:bg-muted"
                  >
                    Modifier
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isPending || attPresentEmployees.length === 0}
                  onClick={handleValidateAttendance}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Valider la journée
                </button>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Employé</th>
                  <th className="px-4 py-3">Type de paie</th>
                  <th className="px-4 py-3 text-right">Pointage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {attPresentEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-xs text-muted-foreground">
                      Aucun employé à pointer pour cette date.
                    </td>
                  </tr>
                ) : (
                  attPresentEmployees.map((e) => {
                    const status = getEmpAttStatus(e.id);
                    return (
                      <tr key={e.id} className="hover:bg-muted/30">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-foreground">{e.fullName}</p>
                          <p className="text-[11px] text-muted-foreground">{e.roleTitle}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${freqBadgeClass(e.payFrequency)}`}>
                            {e.payFrequency}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isAttDayValidated}
                              onClick={() =>
                                setDraftStatuses((prev) => ({ ...prev, [e.id]: "PRESENT" }))
                              }
                              className={`h-7 rounded-md border px-3 text-[11px] font-semibold ${
                                status === "PRESENT"
                                  ? "border-emerald-600 bg-emerald-600 text-white"
                                  : "border-border bg-background text-muted-foreground"
                              } disabled:opacity-70`}
                            >
                              Présent
                            </button>
                            <button
                              type="button"
                              disabled={isAttDayValidated}
                              onClick={() =>
                                setDraftStatuses((prev) => ({ ...prev, [e.id]: "ABSENT" }))
                              }
                              className={`h-7 rounded-md border px-3 text-[11px] font-semibold ${
                                status === "ABSENT"
                                  ? "border-red-600 bg-red-600 text-white"
                                  : "border-border bg-background text-muted-foreground"
                              } disabled:opacity-70`}
                            >
                              Absent
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: CONGÉS & ABSENCES */}
      {subTab === "LEAVES" && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => openLeaveModal("Congé payé")}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajouter un congé / absence
            </button>
          </div>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Employé</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Période</th>
                  <th className="px-4 py-3 text-center">Durée</th>
                  <th className="px-4 py-3">Note</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {leaves.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-muted-foreground">
                      Aucun congé enregistré.
                    </td>
                  </tr>
                ) : (
                  leaves.map((lv) => (
                    <tr key={lv.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-semibold text-foreground">{lv.employeeName}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                          {lv.leaveType}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        Du {fmtShortDate(lv.startDate)} au {fmtShortDate(lv.endDate)}
                      </td>
                      <td className="px-4 py-3 text-center text-xs font-semibold">{lv.days} j</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{lv.note || "—"}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleDeleteLeave(lv.id)}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 text-[11px] font-medium text-red-700 hover:bg-red-100"
                        >
                          <Trash2 className="h-3 w-3" />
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

      {/* TAB: DOCUMENTS RH */}
      {subTab === "DOCS" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {employees.map((e) => (
            <div key={e.id} className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div>
                <p className="font-semibold text-foreground">{e.fullName}</p>
                <p className="text-xs text-muted-foreground">
                  {e.roleTitle} · {e.payFrequency}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setDocModal({ emp: e, docType: "BULLETIN" })}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-border bg-background text-[11px] font-medium hover:bg-muted"
                >
                  <FileText className="h-3.5 w-3.5 text-blue-600" />
                  Fiche de paie
                </button>
                <button
                  type="button"
                  onClick={() => setDocModal({ emp: e, docType: "ATTESTATION" })}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-border bg-background text-[11px] font-medium hover:bg-muted"
                >
                  <FileText className="h-3.5 w-3.5 text-emerald-600" />
                  Attestation
                </button>
                <button
                  type="button"
                  onClick={() => setDocModal({ emp: e, docType: "CERTIFICAT" })}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-border bg-background text-[11px] font-medium hover:bg-muted"
                >
                  <FileText className="h-3.5 w-3.5 text-amber-600" />
                  Certificat
                </button>
                <button
                  type="button"
                  onClick={() => setDocModal({ emp: e, docType: "CONGE" })}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-border bg-background text-[11px] font-medium hover:bg-muted"
                >
                  <CalendarDays className="h-3.5 w-3.5 text-purple-600" />
                  Bon de congé
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB: VERSEMENTS */}
      {subTab === "PAYMENTS" && (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Employé</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Compte</th>
                  <th className="px-4 py-3 text-right">Montant</th>
                  <th className="px-4 py-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-muted-foreground">
                      Aucun versement enregistré.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDateTime(p.paidAt)}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-foreground">{p.employeeName}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium">
                          {p.kind}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{p.account}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-foreground">
                        {formatCurrency(p.amount, currency)}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{p.note || "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: Employé */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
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
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Nom complet *
                  </label>
                  <input
                    required
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Poste
                  </label>
                  <input
                    list="wms-role-list"
                    type="text"
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                  <datalist id="wms-role-list">
                    {ROLE_SUGGESTIONS.map((r) => (
                      <option key={r} value={r} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Téléphone
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0550 00 00 00"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Date de naissance
                  </label>
                  <div className="relative flex items-center">
                    <Calendar className="pointer-events-none absolute left-2.5 z-10 h-4 w-4 text-primary" />
                    <input
                      type="date"
                      value={birthDate}
                      onClick={(e) => {
                        try {
                          e.currentTarget.showPicker();
                        } catch {}
                      }}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="w-full cursor-pointer rounded-lg border border-border bg-background pl-8 pr-3 py-2 text-sm text-foreground"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Fréquence de paie *
                  </label>
                  <select
                    value={payFrequency}
                    onChange={(e) =>
                      setPayFrequency(e.target.value as "Mensuel" | "Hebdomadaire" | "Quotidien")
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    <option value="Mensuel">Mensuel</option>
                    <option value="Hebdomadaire">Hebdomadaire</option>
                    <option value="Quotidien">Quotidien</option>
                  </select>
                </div>
                {payFrequency !== "Quotidien" && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Salaire fixe ({currency}, optionnel)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={monthlySalary}
                      onChange={(e) => setMonthlySalary(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Salaire d&apos;une journée ({currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={dailyRate}
                    onChange={(e) => setDailyRate(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Notes
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-semibold hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Fiche employé */}
      {ficheEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-foreground">Fiche employé</h2>
              <button
                type="button"
                onClick={() => setFicheEmp(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3.5 text-sm">
              <p><span className="text-muted-foreground">Nom & Prénom :</span> <strong>{ficheEmp.fullName}</strong></p>
              <p><span className="text-muted-foreground">Poste :</span> <strong>{ficheEmp.roleTitle}</strong></p>
              <p><span className="text-muted-foreground">Date de naissance :</span> <strong>{fmtShortDate(ficheEmp.birthDate)}</strong></p>
              <p><span className="text-muted-foreground">Téléphone :</span> <strong>{ficheEmp.phone || "—"}</strong></p>
              <p><span className="text-muted-foreground">Type de paie :</span> <strong>{ficheEmp.payFrequency}</strong></p>
              <p><span className="text-muted-foreground">Embauché le :</span> <strong>{fmtShortDate(ficheEmp.hiredAt)}</strong></p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDocModal({ emp: ficheEmp, docType: "BULLETIN" });
                }}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Printer className="h-3.5 w-3.5" />
                Documents RH
              </button>
              <button
                type="button"
                onClick={() => setFicheEmp(null)}
                className="inline-flex h-8 items-center rounded-lg border border-border px-3 text-xs font-semibold hover:bg-muted"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Paiement / Versement */}
      {payEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-foreground">
                  {payKind === "Salaire" ? "Verser le salaire" : "Enregistrer une avance"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {payEmp.fullName} · {payEmp.payFrequency}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayEmp(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="space-y-3">
              {payKind === "Salaire" ? (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Salaire calculé ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={payBaseSalary}
                      onChange={(e) => setPayBaseSalary(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono font-bold text-foreground"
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
                      onChange={(e) => setBonusAmount(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                    />
                  </div>
                  <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-bold text-blue-800">
                    Total à verser :{" "}
                    {formatCurrency(
                      (Number(payBaseSalary) || 0) + (Number(bonusAmount) || 0),
                      currency
                    )}
                  </div>
                </>
              ) : (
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
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono font-bold text-foreground"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Compte de paiement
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
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Note (optionnel)
                </label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayEmp(null)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-semibold hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Valider le versement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Congé / Absence */}
      {leaveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-foreground">Congé / Absence</h2>
              <button
                type="button"
                onClick={() => setLeaveModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveLeaveOrAbsence} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Employé *
                </label>
                <select
                  required
                  value={leaveEmpId}
                  onChange={(e) => setLeaveEmpId(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                >
                  {activeEmployees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName} — {e.roleTitle}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Type
                </label>
                <select
                  value={leaveType}
                  onChange={(e) =>
                    setLeaveType(e.target.value as "Absence" | "Congé payé" | "Congé sans solde")
                  }
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                >
                  <option value="Congé payé">Congé payé</option>
                  <option value="Congé sans solde">Congé sans solde</option>
                  <option value="Absence">Absence</option>
                </select>
              </div>
              {leaveType === "Absence" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Jour d&apos;absence *
                  </label>
                  <div className="relative flex items-center">
                    <Calendar className="pointer-events-none absolute left-2.5 z-10 h-4 w-4 text-primary" />
                    <input
                      type="date"
                      value={absDate}
                      onClick={(e) => {
                        try {
                          e.currentTarget.showPicker();
                        } catch {}
                      }}
                      onChange={(e) => setAbsDate(e.target.value)}
                      className="w-full cursor-pointer rounded-lg border border-border bg-background pl-8 pr-3 py-2 text-sm text-foreground"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-foreground">
                        Du *
                      </label>
                      <div className="relative flex items-center">
                        <Calendar className="pointer-events-none absolute left-2.5 z-10 h-4 w-4 text-primary" />
                        <input
                          type="date"
                          value={leaveStart}
                          onClick={(e) => {
                            try {
                              e.currentTarget.showPicker();
                            } catch {}
                          }}
                          onChange={(e) => setLeaveStart(e.target.value)}
                          className="w-full cursor-pointer rounded-lg border border-border bg-background pl-8 pr-3 py-2 text-sm text-foreground"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-foreground">
                        Au *
                      </label>
                      <div className="relative flex items-center">
                        <Calendar className="pointer-events-none absolute left-2.5 z-10 h-4 w-4 text-primary" />
                        <input
                          type="date"
                          value={leaveEnd}
                          onClick={(e) => {
                            try {
                              e.currentTarget.showPicker();
                            } catch {}
                          }}
                          onChange={(e) => setLeaveEnd(e.target.value)}
                          className="w-full cursor-pointer rounded-lg border border-border bg-background pl-8 pr-3 py-2 text-sm text-foreground"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                    Durée : {leaveRangeDays} jour(s)
                  </div>
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Motif / Note (optionnel)
                </label>
                <input
                  type="text"
                  value={leaveNote}
                  onChange={(e) => setLeaveNote(e.target.value)}
                  placeholder="Ex: Congé annuel, maladie..."
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLeaveModalOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-semibold hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Aperçu A4 Documents RH */}
      {docModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 print:hidden">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ["BULLETIN", "Fiche de paie"],
                    ["ATTESTATION", "Attestation de travail"],
                    ["CERTIFICAT", "Certificat de travail"],
                    ["CONGE", "Bon de congé"],
                  ] as const
                ).map(([type, label]) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setDocModal({ emp: docModal.emp, docType: type })}
                    className={tabClass(docModal.docType === type)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimer / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setDocModal(null)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto bg-slate-100 p-6">
              <div className="mx-auto min-h-[600px] max-w-[210mm] rounded-lg bg-white p-8 text-slate-900 shadow">
                <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
                  <div>
                    <h2 className="text-lg font-extrabold uppercase">{companyName}</h2>
                    {companyAddress && <p className="text-xs text-slate-600">{companyAddress}</p>}
                    {companyPhone && <p className="text-xs text-slate-600">Tél : {companyPhone}</p>}
                    {(companyRc || companyNif) && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        {companyRc ? `RC : ${companyRc}` : ""} {companyNif ? `· NIF : ${companyNif}` : ""}
                      </p>
                    )}
                  </div>
                  <div className="text-right text-xs text-slate-600">
                    <p>Date : {fmtShortDate(new Date().toISOString())}</p>
                    <p className="mt-1 font-bold text-slate-900">
                      {docModal.docType === "BULLETIN" && "FICHE DE PAIE"}
                      {docModal.docType === "ATTESTATION" && "ATTESTATION DE TRAVAIL"}
                      {docModal.docType === "CERTIFICAT" && "CERTIFICAT DE TRAVAIL"}
                      {docModal.docType === "CONGE" && "BON DE CONGÉ"}
                    </p>
                  </div>
                </div>

                <div className="mt-6 space-y-4 text-sm leading-relaxed">
                  {docModal.docType === "BULLETIN" && (
                    <>
                      <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                        <p><strong>Nom & Prénom :</strong> {docModal.emp.fullName}</p>
                        <p><strong>Poste :</strong> {docModal.emp.roleTitle}</p>
                        <p><strong>Date de naissance :</strong> {fmtShortDate(docModal.emp.birthDate)}</p>
                        <p><strong>Téléphone :</strong> {docModal.emp.phone || "—"}</p>
                        <p><strong>Période :</strong> {currentMonthKey}</p>
                        <p><strong>Type de paie :</strong> {docModal.emp.payFrequency}</p>
                      </div>
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-900 text-white">
                            <th className="border border-slate-300 px-3 py-2 text-left">Rubrique</th>
                            <th className="border border-slate-300 px-3 py-2 text-right">Montant ({currency})</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="border border-slate-300 px-3 py-2">
                              Salaire / Rémunération ({docModal.emp.workedDaysThisMonth} j travaillés)
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right">
                              {formatCurrency(
                                docModal.emp.monthlySalary > 0
                                  ? docModal.emp.monthlySalary
                                  : docModal.emp.workedDaysThisMonth * docModal.emp.dailyRate,
                                currency
                              )}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-300 px-3 py-2">Avances déduites</td>
                            <td className="border border-slate-300 px-3 py-2 text-right">
                              - {formatCurrency(docModal.emp.advancesThisMonth, currency)}
                            </td>
                          </tr>
                          <tr className="bg-slate-100 font-bold">
                            <td className="border border-slate-300 px-3 py-2">Total versé ce mois</td>
                            <td className="border border-slate-300 px-3 py-2 text-right">
                              {formatCurrency(docModal.emp.paidThisMonth, currency)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </>
                  )}

                  {docModal.docType === "ATTESTATION" && (
                    <p>
                      Je soussigné(e), responsable de l&apos;entreprise <strong>{companyName}</strong>, atteste que{" "}
                      <strong>{docModal.emp.fullName}</strong>, né(e) le{" "}
                      <strong>{fmtShortDate(docModal.emp.birthDate)}</strong>, est employé(e) au sein de notre
                      établissement en qualité de <strong>{docModal.emp.roleTitle}</strong> depuis le{" "}
                      <strong>{fmtShortDate(docModal.emp.hiredAt)}</strong> à ce jour.
                      <br />
                      <br />
                      La présente attestation est délivrée à l&apos;intéressé(e) pour servir et valoir ce que de droit.
                    </p>
                  )}

                  {docModal.docType === "CERTIFICAT" && (
                    <p>
                      Je soussigné(e), représentant de <strong>{companyName}</strong>, certifie que{" "}
                      <strong>{docModal.emp.fullName}</strong>, né(e) le{" "}
                      <strong>{fmtShortDate(docModal.emp.birthDate)}</strong>, a exercé les fonctions de{" "}
                      <strong>{docModal.emp.roleTitle}</strong> du{" "}
                      <strong>{fmtShortDate(docModal.emp.hiredAt)}</strong> au{" "}
                      <strong>{fmtShortDate(new Date().toISOString())}</strong>.
                      <br />
                      <br />
                      Il/Elle nous quitte libre de tout engagement. Ce certificat lui est délivré pour servir et valoir ce que de droit.
                    </p>
                  )}

                  {docModal.docType === "CONGE" && (
                    <div className="space-y-2">
                      <p>
                        L&apos;employé(e) <strong>{docModal.emp.fullName}</strong> ({docModal.emp.roleTitle}) bénéficie d&apos;une autorisation de congé :
                      </p>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                        {leaves.find((l) => l.employeeId === docModal.emp.id) ? (
                          (() => {
                            const lv = leaves.find((l) => l.employeeId === docModal.emp.id)!;
                            return (
                              <>
                                <p><strong>Type :</strong> {lv.leaveType}</p>
                                <p><strong>Période :</strong> Du {fmtShortDate(lv.startDate)} au {fmtShortDate(lv.endDate)} ({lv.days} jour(s))</p>
                                <p><strong>Motif :</strong> {lv.note || "—"}</p>
                              </>
                            );
                          })()
                        ) : (
                          <p>Aucun congé enregistré pour cet employé.</p>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="mt-16 flex justify-between pt-12 text-xs">
                    <div className="text-center">
                      <p className="font-semibold">Signature de l&apos;employé</p>
                    </div>
                    <div className="text-center">
                      <p className="font-semibold">Cachet & Signature de la Direction</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
