import { prisma } from "@/lib/prisma";

export interface SalaryPaymentDTO {
  id: string;
  employeeId: string;
  employeeName: string;
  roleTitle: string;
  kind: string;
  amount: number;
  account: string;
  monthKey: string;
  paidAt: string;
  note: string | null;
}

export interface AttendanceDTO {
  id: string;
  employeeId: string;
  dateKey: string;
  monthKey: string;
  status: "PRESENT" | "ABSENT" | "LEAVE";
  validated: boolean;
  note: string | null;
}

export interface LeaveDTO {
  id: string;
  employeeId: string;
  employeeName: string;
  leaveType: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  days: number;
  note: string | null;
  createdAt: string;
}

export interface EmployeeDTO {
  id: string;
  fullName: string;
  roleTitle: string;
  phone: string;
  birthDate: string | null;
  payFrequency: string;
  monthlySalary: number;
  dailyRate: number;
  hiredAt: string;
  isActive: boolean;
  notes: string | null;
  advancesThisMonth: number;
  paidThisMonth: number;
  remainingThisMonth: number;
  dueNow: number;
  isDue: boolean;
  isSettled: boolean;
  debtToDeduct: number;
  pendingAbsenceDays: number;
  pendingAbsenceDeduction: number;
  workedDaysThisMonth: number;
  absentDaysThisMonth: number;
  leaveDaysThisMonth: number;
  dueStatusLabel: string;
}

function getAlgiersNow(): Date {
  const now = new Date();
  return new Date(now.toLocaleString("en-US", { timeZone: "Africa/Algiers" }));
}

function getPeriodKey(d: Date, freq: string): string {
  const y = d.getFullYear();
  const m = d.getMonth();
  const day = d.getDate();
  if (freq === "Quotidien") {
    return `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  if (freq === "Hebdomadaire") {
    const sun = new Date(y, m, day - d.getDay());
    return `${sun.getFullYear()}-${String(sun.getMonth() + 1).padStart(2, "0")}-${String(sun.getDate()).padStart(2, "0")}`;
  }
  return `${y}-${String(m + 1).padStart(2, "0")}`;
}

function nextPeriodKey(key: string, freq: string): string {
  const [y = 2026, m = 1, day = 1] = key.split("-").map(Number);
  if (freq === "Quotidien") {
    const d = new Date(y, m - 1, day + 1);
    return getPeriodKey(d, freq);
  }
  if (freq === "Hebdomadaire") {
    const d = new Date(y, m - 1, day + 7);
    return getPeriodKey(d, freq);
  }
  const d = new Date(y, m, 1);
  return getPeriodKey(d, freq);
}

function toDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function getPersonnelData(workspaceId: string) {
  const algiersNow = getAlgiersNow();
  const year = algiersNow.getFullYear();
  const month = algiersNow.getMonth();
  const dayOfMonth = algiersNow.getDate();
  const dayOfWeek = algiersNow.getDay();
  const hour = algiersNow.getHours();
  const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
  const currentMonthKey = `${year}-${String(month + 1).padStart(2, "0")}`;
  const monthStartKey = `${currentMonthKey}-01`;
  const monthEndKey = `${currentMonthKey}-${String(lastDayOfMonth).padStart(2, "0")}`;

  const [employees, payments, unsettledAbsences, attendances, leaves] =
    await Promise.all([
      prisma.employee.findMany({
        where: { workspaceId },
        orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
      }),
      prisma.salaryPayment.findMany({
        where: { workspaceId },
        orderBy: { paidAt: "desc" },
        include: {
          employee: { select: { fullName: true, roleTitle: true } },
        },
      }),
      prisma.employeeAbsence.findMany({
        where: { workspaceId, settled: false },
        select: { employeeId: true, days: true },
      }),
      prisma.employeeAttendance.findMany({
        where: { workspaceId },
        orderBy: { dateKey: "desc" },
      }),
      prisma.employeeLeave.findMany({
        where: { workspaceId },
        orderBy: { startDate: "desc" },
        include: {
          employee: { select: { fullName: true } },
        },
      }),
    ]);

  const absDaysByEmp = new Map<string, number>();
  for (const a of unsettledAbsences) {
    absDaysByEmp.set(a.employeeId, (absDaysByEmp.get(a.employeeId) ?? 0) + Number(a.days));
  }

  const workedByEmp = new Map<string, number>();
  const absentAttByEmp = new Map<string, number>();
  for (const att of attendances) {
    if (att.monthKey !== currentMonthKey) continue;
    if (att.status === "PRESENT") {
      workedByEmp.set(att.employeeId, (workedByEmp.get(att.employeeId) ?? 0) + 1);
    } else if (att.status === "ABSENT") {
      absentAttByEmp.set(att.employeeId, (absentAttByEmp.get(att.employeeId) ?? 0) + 1);
    }
  }

  const leaveDaysByEmp = new Map<string, number>();
  for (const lv of leaves) {
    const startKey = toDateKey(lv.startDate);
    const endKey = toDateKey(lv.endDate);
    if (endKey < monthStartKey || startKey > monthEndKey) continue;
    const effStart = startKey < monthStartKey ? monthStartKey : startKey;
    const effEnd = endKey > monthEndKey ? monthEndKey : endKey;
    const d1 = new Date(`${effStart}T00:00:00Z`).getTime();
    const d2 = new Date(`${effEnd}T00:00:00Z`).getTime();
    const overlapDays = Math.max(0, Math.round((d2 - d1) / 86_400_000) + 1);
    leaveDaysByEmp.set(lv.employeeId, (leaveDaysByEmp.get(lv.employeeId) ?? 0) + overlapDays);
  }

  const paidByEmp = new Map<string, number>();
  const advancesByEmp = new Map<string, number>();
  const paymentsByEmp = new Map<string, { paidAt: Date; kind: string; amount: number }[]>();

  for (const p of payments) {
    const amt = Number(p.amount);
    if (p.monthKey === currentMonthKey) {
      paidByEmp.set(p.employeeId, (paidByEmp.get(p.employeeId) ?? 0) + amt);
      if (p.kind === "Avance") {
        advancesByEmp.set(p.employeeId, (advancesByEmp.get(p.employeeId) ?? 0) + amt);
      }
    }
    const list = paymentsByEmp.get(p.employeeId) ?? [];
    list.push({ paidAt: p.paidAt, kind: p.kind, amount: amt });
    paymentsByEmp.set(p.employeeId, list);
  }

  const employeeDTOs: EmployeeDTO[] = employees.map((e) => {
    const salary = Number(e.monthlySalary);
    const customDailyRate = Number(e.dailyRate ?? 0);
    const freq = e.payFrequency || "Mensuel";
    const paid = paidByEmp.get(e.id) ?? 0;
    const advances = advancesByEmp.get(e.id) ?? 0;
    const currentPeriodKey = getPeriodKey(algiersNow, freq);
    const workedDaysThisMonth = workedByEmp.get(e.id) ?? 0;
    const absentDaysThisMonth = absentAttByEmp.get(e.id) ?? 0;
    const leaveDaysThisMonth = leaveDaysByEmp.get(e.id) ?? 0;

    const periodMap = new Map<string, number>();
    const hasSalaryPaidInPeriod = new Set<string>();
    let earliestPastKey: string | null = null;
    for (const p of paymentsByEmp.get(e.id) ?? []) {
      if (p.kind !== "Salaire" && p.kind !== "Avance") continue;
      const pLocal = new Date(p.paidAt.toLocaleString("en-US", { timeZone: "Africa/Algiers" }));
      const pk = getPeriodKey(pLocal, freq);
      periodMap.set(pk, (periodMap.get(pk) ?? 0) + p.amount);
      if (p.kind === "Salaire") hasSalaryPaidInPeriod.add(pk);
      if (pk < currentPeriodKey && (!earliestPastKey || pk < earliestPastKey)) {
        earliestPastKey = pk;
      }
    }

    let carryDebt = 0;
    if (salary > 0 && earliestPastKey) {
      let cursor = earliestPastKey;
      let guard = 0;
      while (cursor < currentPeriodKey && guard < 240) {
        const pAmt = periodMap.get(cursor) ?? 0;
        carryDebt = Math.max(0, carryDebt + pAmt - salary);
        cursor = nextPeriodKey(cursor, freq);
        guard += 1;
      }
    }

    const basePaidCurrent = periodMap.get(currentPeriodKey) ?? 0;
    const effectivePaidCurrent = carryDebt + basePaidCurrent;
    const pendingAbsenceDays = absDaysByEmp.get(e.id) ?? 0;
    const effectiveDailyRate =
      customDailyRate > 0
        ? customDailyRate
        : freq === "Quotidien"
        ? salary
        : freq === "Hebdomadaire"
        ? Math.round(salary / 6)
        : Math.round(salary / 30);

    const isPresenceMode = customDailyRate > 0 && (freq === "Quotidien" || salary === 0);
    const grossForPeriod = isPresenceMode
      ? workedDaysThisMonth * effectiveDailyRate
      : salary;
    const pendingAbsenceDeduction = isPresenceMode
      ? 0
      : Math.round(pendingAbsenceDays * effectiveDailyRate);
    const netSalaryForPeriod = Math.max(0, grossForPeriod - pendingAbsenceDeduction);

    const hasSalaryPaidCurrent = hasSalaryPaidInPeriod.has(currentPeriodKey);
    const isSettled =
      e.isActive &&
      (hasSalaryPaidCurrent ||
        (grossForPeriod > 0 &&
          effectivePaidCurrent >= netSalaryForPeriod &&
          (effectivePaidCurrent > 0 || pendingAbsenceDeduction >= grossForPeriod)));
    const debtToDeduct = e.isActive
      ? hasSalaryPaidCurrent
        ? 0
        : isSettled
        ? Math.max(0, effectivePaidCurrent - netSalaryForPeriod)
        : carryDebt
      : 0;

    let dueNow = 0;
    let isDue = false;
    let dueStatusLabel = "Inactif";

    if (e.isActive) {
      if (freq === "Quotidien") {
        if (isSettled) {
          dueNow = 0;
          isDue = false;
          dueStatusLabel = "Réglé aujourd'hui";
        } else if (hour >= 17 || workedDaysThisMonth > 0) {
          dueNow = Math.max(0, netSalaryForPeriod - effectivePaidCurrent);
          isDue = dueNow > 0;
          dueStatusLabel = "À régler";
        } else {
          dueNow = 0;
          isDue = false;
          dueStatusLabel = "En cours (échéance 17h00)";
        }
      } else if (freq === "Hebdomadaire") {
        if (isSettled) {
          dueNow = 0;
          isDue = false;
          dueStatusLabel = "Réglé cette semaine";
        } else if (dayOfWeek >= 4) {
          dueNow = Math.max(0, netSalaryForPeriod - effectivePaidCurrent);
          isDue = dueNow > 0;
          dueStatusLabel = "Échéance fin de semaine";
        } else {
          dueNow = 0;
          isDue = false;
          dueStatusLabel = "En cours (échéance jeudi)";
        }
      } else {
        if (isSettled) {
          dueNow = 0;
          isDue = false;
          dueStatusLabel = "Réglé ce mois";
        } else if (dayOfMonth >= lastDayOfMonth) {
          dueNow = Math.max(0, netSalaryForPeriod - effectivePaidCurrent);
          isDue = dueNow > 0;
          dueStatusLabel = "Échéance fin de mois";
        } else {
          dueNow = 0;
          isDue = false;
          dueStatusLabel = `En cours (fin de mois le ${lastDayOfMonth}/${String(month + 1).padStart(2, "0")})`;
        }
      }
    }

    return {
      id: e.id,
      fullName: e.fullName,
      roleTitle: e.roleTitle,
      phone: e.phone,
      birthDate: e.birthDate ? toDateKey(e.birthDate) : null,
      payFrequency: freq,
      monthlySalary: salary,
      dailyRate: customDailyRate,
      hiredAt: e.hiredAt.toISOString(),
      isActive: e.isActive,
      notes: e.notes,
      advancesThisMonth: advances,
      paidThisMonth: paid,
      remainingThisMonth: dueNow,
      dueNow,
      isDue,
      isSettled,
      debtToDeduct,
      pendingAbsenceDays,
      pendingAbsenceDeduction,
      workedDaysThisMonth,
      absentDaysThisMonth,
      leaveDaysThisMonth,
      dueStatusLabel,
    };
  });

  const dueEmployees = employeeDTOs.filter((e) => e.isDue);
  const dueSummary = {
    dueCount: dueEmployees.length,
    totalDueNow: dueEmployees.reduce((s, e) => s + e.dueNow, 0),
  };

  const paymentDTOs: SalaryPaymentDTO[] = payments.map((p) => ({
    id: p.id,
    employeeId: p.employeeId,
    employeeName: p.employee.fullName,
    roleTitle: p.employee.roleTitle,
    kind: p.kind,
    amount: Number(p.amount),
    account: p.account,
    monthKey: p.monthKey,
    paidAt: p.paidAt.toISOString(),
    note: p.note,
  }));

  const attendanceDTOs: AttendanceDTO[] = attendances.map((a) => ({
    id: a.id,
    employeeId: a.employeeId,
    dateKey: a.dateKey,
    monthKey: a.monthKey,
    status: (a.status === "ABSENT" || a.status === "LEAVE" ? a.status : "PRESENT"),
    validated: a.validated,
    note: a.note,
  }));

  const leaveDTOs: LeaveDTO[] = leaves.map((l) => ({
    id: l.id,
    employeeId: l.employeeId,
    employeeName: l.employee.fullName,
    leaveType: l.leaveType,
    startDate: toDateKey(l.startDate),
    endDate: toDateKey(l.endDate),
    days: l.days,
    note: l.note,
    createdAt: l.createdAt.toISOString(),
  }));

  return {
    currentMonthKey,
    employees: employeeDTOs,
    payments: paymentDTOs,
    attendances: attendanceDTOs,
    leaves: leaveDTOs,
    dueSummary,
  };
}
