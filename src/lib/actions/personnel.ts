"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkRole, requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPersonnelData } from "@/lib/queries/personnel";
import type { ActionResult } from "@/lib/types/cod";

const HR_ALLOWED_ROLES = ["OWNER", "ADMIN"] as const;
const HR_DENIED_MSG =
  "Accès refusé : la gestion du personnel et de la paie est réservée à l'administrateur.";

const saveEmployeeSchema = z.object({
  id: z.string().trim().min(1).optional(),
  fullName: z.string().trim().min(1, "Le nom de l'employé est obligatoire.").max(150),
  roleTitle: z.string().trim().max(100).default("Employé"),
  phone: z.string().trim().max(40).default(""),
  birthDate: z.string().trim().optional().nullable(),
  payFrequency: z.enum(["Mensuel", "Hebdomadaire", "Quotidien"]).default("Mensuel"),
  monthlySalary: z.coerce.number().finite().min(0).default(0),
  dailyRate: z.coerce.number().finite().min(0).default(0),
  notes: z.string().trim().max(400).nullable().optional(),
});

const salaryPaymentSchema = z.object({
  employeeId: z.string().trim().min(1, "Employé requis."),
  kind: z.enum(["Salaire", "Avance", "Prime"]).default("Salaire"),
  amount: z.coerce.number().finite().positive("Le montant doit être supérieur à 0."),
  account: z.string().trim().max(80).default("Espèces"),
  note: z.string().trim().max(400).nullable().optional(),
});

const batchPaySchema = z.object({
  account: z.string().trim().max(80).default("Espèces"),
  items: z.array(
    z.object({
      employeeId: z.string().trim().min(1),
      amount: z.coerce.number().finite().positive(),
    })
  ),
});

const absenceSchema = z.object({
  employeeId: z.string().trim().min(1, "Employé requis."),
  days: z.coerce.number().finite().positive("Le nombre de jours d'absence doit être supérieur à 0.").max(31),
  absenceDate: z.string().trim().optional(),
  note: z.string().trim().max(300).nullable().optional(),
});

const attendanceDaySchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide (AAAA-MM-JJ)."),
  entries: z.array(
    z.object({
      employeeId: z.string().trim().min(1),
      status: z.enum(["PRESENT", "ABSENT", "LEAVE"]),
      note: z.string().trim().max(250).optional().nullable(),
    })
  ),
  validate: z.boolean().default(true),
});

const leaveSchema = z.object({
  employeeId: z.string().trim().min(1, "Employé requis."),
  leaveType: z.enum(["Congé payé", "Congé sans solde"]).default("Congé payé"),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date de début invalide."),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date de fin invalide."),
  note: z.string().trim().max(300).optional().nullable(),
});

function revalidatePersonnelPaths() {
  revalidatePath("/personnel");
  revalidatePath("/finance");
  revalidatePath("/");
}

export async function saveEmployee(input: {
  id?: string;
  fullName: string;
  roleTitle: string;
  phone: string;
  birthDate?: string | null;
  payFrequency?: string;
  monthlySalary: number;
  dailyRate?: number;
  notes?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const denied = checkRole(session, HR_ALLOWED_ROLES, HR_DENIED_MSG);
  if (denied) return denied;

  const parsed = saveEmployeeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données employé invalides.",
    };
  }
  const data = parsed.data;
  const parsedBirthDate =
    data.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(data.birthDate)
      ? new Date(`${data.birthDate}T00:00:00Z`)
      : null;

  try {
    if (data.id) {
      await prisma.employee.update({
        where: { id: data.id, workspaceId: session.workspaceId },
        data: {
          fullName: data.fullName,
          roleTitle: data.roleTitle || "Employé",
          phone: data.phone,
          birthDate: parsedBirthDate,
          payFrequency: data.payFrequency,
          monthlySalary: data.payFrequency === "Quotidien" ? 0 : data.monthlySalary,
          dailyRate: data.dailyRate,
          notes: data.notes || null,
        },
      });
      revalidatePersonnelPaths();
      return { ok: true, data: { id: data.id } };
    }

    const created = await prisma.employee.create({
      data: {
        workspaceId: session.workspaceId,
        fullName: data.fullName,
        roleTitle: data.roleTitle || "Employé",
        phone: data.phone,
        birthDate: parsedBirthDate,
        payFrequency: data.payFrequency,
        monthlySalary: data.payFrequency === "Quotidien" ? 0 : data.monthlySalary,
        dailyRate: data.dailyRate,
        notes: data.notes || null,
      },
      select: { id: true },
    });

    await prisma.auditLog.create({
      data: {
        workspaceId: session.workspaceId,
        userId: session.sub,
        action: "EMPLOYEE_CREATED",
        entityType: "Employee",
        entityId: created.id,
        afterData: {
          fullName: data.fullName,
          roleTitle: data.roleTitle,
          payFrequency: data.payFrequency,
          monthlySalary: data.monthlySalary,
          dailyRate: data.dailyRate,
        },
      },
    });

    revalidatePersonnelPaths();
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de l'enregistrement.",
    };
  }
}

export async function toggleEmployeeActive(
  employeeId: string,
  isActive: boolean
): Promise<ActionResult> {
  const session = await requireSession();
  const denied = checkRole(session, HR_ALLOWED_ROLES, HR_DENIED_MSG);
  if (denied) return denied;

  if (!employeeId?.trim()) {
    return { ok: false, error: "Identifiant employé requis." };
  }

  try {
    await prisma.employee.update({
      where: { id: employeeId, workspaceId: session.workspaceId },
      data: { isActive: Boolean(isActive) },
    });
    revalidatePersonnelPaths();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Impossible de modifier le statut.",
    };
  }
}

export async function recordSalaryPayment(input: {
  employeeId: string;
  kind: "Salaire" | "Avance" | "Prime";
  amount: number;
  account: string;
  note?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const denied = checkRole(session, HR_ALLOWED_ROLES, HR_DENIED_MSG);
  if (denied) return denied;

  const parsed = salaryPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données de paiement invalides.",
    };
  }
  const { employeeId, kind, amount, account, note } = parsed.data;

  if (kind === "Salaire") {
    const pData = await getPersonnelData(session.workspaceId);
    const target = pData.employees.find((e) => e.id === employeeId);
    if (target?.isSettled) {
      return {
        ok: false,
        error:
          "Le salaire de cette période est déjà réglé (double paiement interdit). Utilisez « Avance » pour une avance sur la prochaine paie.",
      };
    }
  }

  try {
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    const payment = await prisma.$transaction(async (tx) => {
      const emp = await tx.employee.findFirst({
        where: { id: employeeId, workspaceId: session.workspaceId },
        select: { id: true, fullName: true, roleTitle: true },
      });
      if (!emp) {
        throw new Error("Employé introuvable.");
      }

      const created = await tx.salaryPayment.create({
        data: {
          workspaceId: session.workspaceId,
          employeeId: emp.id,
          kind,
          amount,
          account: account || "Espèces",
          monthKey,
          paidAt: now,
          note: note || null,
        },
        select: { id: true },
      });

      await tx.codLedgerEntry.create({
        data: {
          workspaceId: session.workspaceId,
          type: "CHARGE",
          direction: "DEBIT",
          category: "Salaires & Personnel",
          account: account || "Espèces",
          reference: kind.toUpperCase(),
          amount,
          cogs: 0,
          entryDate: now,
          note: `${kind} — ${emp.fullName} (${emp.roleTitle})${note ? ` · ${note}` : ""}`,
        },
      });

      if (kind === "Salaire") {
        await tx.employeeAbsence.updateMany({
          where: {
            workspaceId: session.workspaceId,
            employeeId: emp.id,
            settled: false,
          },
          data: { settled: true },
        });
      }

      await tx.auditLog.create({
        data: {
          workspaceId: session.workspaceId,
          userId: session.sub,
          action: "SALARY_PAYMENT",
          entityType: "SalaryPayment",
          entityId: created.id,
          afterData: {
            employee: emp.fullName,
            kind,
            amount,
            account,
          },
        },
      });

      return created;
    });

    revalidatePersonnelPaths();
    return { ok: true, data: { id: payment.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur de paiement.",
    };
  }
}

export async function payAllDueSalaries(input: {
  account: string;
  items: { employeeId: string; amount: number }[];
}): Promise<ActionResult<{ count: number; total: number }>> {
  const session = await requireSession();
  const denied = checkRole(session, HR_ALLOWED_ROLES, HR_DENIED_MSG);
  if (denied) return denied;

  const parsed = batchPaySchema.safeParse(input);
  if (!parsed.success || parsed.data.items.length === 0) {
    return { ok: false, error: "Aucune paie valide à régler." };
  }
  const { account, items: validItems } = parsed.data;

  try {
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    const result = await prisma.$transaction(async (tx) => {
      let total = 0;
      let count = 0;

      for (const item of validItems) {
        const emp = await tx.employee.findFirst({
          where: { id: item.employeeId, workspaceId: session.workspaceId, isActive: true },
          select: { id: true, fullName: true, roleTitle: true, payFrequency: true },
        });
        if (!emp) continue;

        const amt = Number(item.amount);
        await tx.salaryPayment.create({
          data: {
            workspaceId: session.workspaceId,
            employeeId: emp.id,
            kind: "Salaire",
            amount: amt,
            account,
            monthKey,
            paidAt: now,
            note: `Règlement échéance (${emp.payFrequency})`,
          },
        });

        await tx.employeeAbsence.updateMany({
          where: {
            workspaceId: session.workspaceId,
            employeeId: emp.id,
            settled: false,
          },
          data: { settled: true },
        });

        await tx.codLedgerEntry.create({
          data: {
            workspaceId: session.workspaceId,
            type: "CHARGE",
            direction: "DEBIT",
            category: "Salaires & Personnel",
            account,
            reference: "SALAIRE",
            amount: amt,
            cogs: 0,
            entryDate: now,
            note: `Salaire (${emp.payFrequency}) — ${emp.fullName} (${emp.roleTitle})`,
          },
        });

        total += amt;
        count += 1;
      }

      if (count > 0) {
        await tx.auditLog.create({
          data: {
            workspaceId: session.workspaceId,
            userId: session.sub,
            action: "SALARY_BATCH_PAYMENT",
            entityType: "SalaryPayment",
            entityId: monthKey,
            afterData: { count, total, account },
          },
        });
      }

      return { count, total };
    });

    revalidatePersonnelPaths();
    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors du règlement groupé.",
    };
  }
}

export async function recordEmployeeAbsence(input: {
  employeeId: string;
  days: number;
  absenceDate?: string;
  note?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const denied = checkRole(session, HR_ALLOWED_ROLES, HR_DENIED_MSG);
  if (denied) return denied;

  const parsed = absenceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données d'absence invalides.",
    };
  }
  const { employeeId, days, absenceDate, note } = parsed.data;

  try {
    const emp = await prisma.employee.findFirst({
      where: { id: employeeId, workspaceId: session.workspaceId },
      select: { id: true, fullName: true },
    });
    if (!emp) {
      return { ok: false, error: "Employé introuvable." };
    }

    const d = absenceDate ? new Date(absenceDate) : new Date();
    const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
    const monthKey = `${validDate.getFullYear()}-${String(validDate.getMonth() + 1).padStart(2, "0")}`;

    const created = await prisma.employeeAbsence.create({
      data: {
        workspaceId: session.workspaceId,
        employeeId: emp.id,
        days,
        absenceDate: validDate,
        monthKey,
        note: note || null,
        settled: false,
      },
      select: { id: true },
    });

    await prisma.auditLog.create({
      data: {
        workspaceId: session.workspaceId,
        userId: session.sub,
        action: "EMPLOYEE_ABSENCE",
        entityType: "EmployeeAbsence",
        entityId: created.id,
        afterData: { employee: emp.fullName, days, monthKey },
      },
    });

    revalidatePersonnelPaths();
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de l'enregistrement de l'absence.",
    };
  }
}

export async function saveAttendanceDay(input: {
  dateKey: string;
  entries: { employeeId: string; status: "PRESENT" | "ABSENT" | "LEAVE"; note?: string | null }[];
  validate?: boolean;
}): Promise<ActionResult<{ count: number }>> {
  const session = await requireSession();
  const denied = checkRole(session, HR_ALLOWED_ROLES, HR_DENIED_MSG);
  if (denied) return denied;

  const parsed = attendanceDaySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données de présence invalides.",
    };
  }
  const { dateKey, entries, validate } = parsed.data;
  const monthKey = dateKey.slice(0, 7);

  try {
    const count = await prisma.$transaction(async (tx) => {
      let saved = 0;
      for (const entry of entries) {
        const emp = await tx.employee.findFirst({
          where: { id: entry.employeeId, workspaceId: session.workspaceId },
          select: { id: true },
        });
        if (!emp) continue;

        await tx.employeeAttendance.upsert({
          where: {
            employeeId_dateKey: {
              employeeId: emp.id,
              dateKey,
            },
          },
          update: {
            status: entry.status,
            note: entry.note || null,
            validated: validate,
            monthKey,
          },
          create: {
            workspaceId: session.workspaceId,
            employeeId: emp.id,
            dateKey,
            monthKey,
            status: entry.status,
            note: entry.note || null,
            validated: validate,
          },
        });
        saved += 1;
      }
      return saved;
    });

    revalidatePersonnelPaths();
    return { ok: true, data: { count } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de la sauvegarde des présences.",
    };
  }
}

export async function reopenAttendanceDay(dateKey: string): Promise<ActionResult> {
  const session = await requireSession();
  const denied = checkRole(session, HR_ALLOWED_ROLES, HR_DENIED_MSG);
  if (denied) return denied;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return { ok: false, error: "Date invalide." };
  }

  try {
    await prisma.employeeAttendance.updateMany({
      where: { workspaceId: session.workspaceId, dateKey },
      data: { validated: false },
    });
    revalidatePersonnelPaths();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Impossible de rouvrir la journée.",
    };
  }
}

export async function saveEmployeeLeave(input: {
  employeeId: string;
  leaveType: "Congé payé" | "Congé sans solde";
  startDate: string;
  endDate: string;
  note?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const denied = checkRole(session, HR_ALLOWED_ROLES, HR_DENIED_MSG);
  if (denied) return denied;

  const parsed = leaveSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données de congé invalides.",
    };
  }
  const { employeeId, leaveType, startDate, endDate, note } = parsed.data;
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (end < start) {
    return { ok: false, error: "La date de fin doit être postérieure ou égale à la date de début." };
  }
  const days = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;

  try {
    const emp = await prisma.employee.findFirst({
      where: { id: employeeId, workspaceId: session.workspaceId },
      select: { id: true, fullName: true },
    });
    if (!emp) {
      return { ok: false, error: "Employé introuvable." };
    }

    const created = await prisma.employeeLeave.create({
      data: {
        workspaceId: session.workspaceId,
        employeeId: emp.id,
        leaveType,
        startDate: start,
        endDate: end,
        days,
        note: note || null,
      },
      select: { id: true },
    });

    await prisma.auditLog.create({
      data: {
        workspaceId: session.workspaceId,
        userId: session.sub,
        action: "EMPLOYEE_LEAVE",
        entityType: "EmployeeLeave",
        entityId: created.id,
        afterData: { employee: emp.fullName, leaveType, startDate, endDate, days },
      },
    });

    revalidatePersonnelPaths();
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de l'enregistrement du congé.",
    };
  }
}

export async function deleteEmployeeLeave(leaveId: string): Promise<ActionResult> {
  const session = await requireSession();
  const denied = checkRole(session, HR_ALLOWED_ROLES, HR_DENIED_MSG);
  if (denied) return denied;

  if (!leaveId?.trim()) {
    return { ok: false, error: "Identifiant de congé requis." };
  }

  try {
    await prisma.employeeLeave.deleteMany({
      where: { id: leaveId, workspaceId: session.workspaceId },
    });
    revalidatePersonnelPaths();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Impossible de supprimer ce congé.",
    };
  }
}
