"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPersonnelData } from "@/lib/queries/personnel";
import type { ActionResult } from "@/lib/types/cod";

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
  payFrequency?: string;
  monthlySalary: number;
  notes?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const fullName = input.fullName.trim();
  const roleTitle = input.roleTitle.trim() || "Employé";
  const phone = input.phone.trim();
  const payFrequency = ["Mensuel", "Hebdomadaire", "Quotidien"].includes(
    input.payFrequency ?? ""
  )
    ? input.payFrequency!
    : "Mensuel";
  const monthlySalary = Math.max(0, Number(input.monthlySalary) || 0);

  if (!fullName) {
    return { ok: false, error: "Le nom de l'employé est obligatoire." };
  }

  try {
    if (input.id) {
      await prisma.employee.update({
        where: { id: input.id, workspaceId: session.workspaceId },
        data: {
          fullName,
          roleTitle,
          phone,
          payFrequency,
          monthlySalary,
          notes: input.notes?.trim() || null,
        },
      });
      revalidatePersonnelPaths();
      return { ok: true, data: { id: input.id } };
    }

    const created = await prisma.employee.create({
      data: {
        workspaceId: session.workspaceId,
        fullName,
        roleTitle,
        phone,
        payFrequency,
        monthlySalary,
        notes: input.notes?.trim() || null,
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
        afterData: { fullName, roleTitle, payFrequency, monthlySalary },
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
  try {
    await prisma.employee.update({
      where: { id: employeeId, workspaceId: session.workspaceId },
      data: { isActive },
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
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Le montant doit être supérieur à 0." };
  }

  if (input.kind === "Salaire") {
    const pData = await getPersonnelData(session.workspaceId);
    const target = pData.employees.find((e) => e.id === input.employeeId);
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
        where: { id: input.employeeId, workspaceId: session.workspaceId },
        select: { id: true, fullName: true, roleTitle: true },
      });
      if (!emp) {
        throw new Error("Employé introuvable.");
      }

      const created = await tx.salaryPayment.create({
        data: {
          workspaceId: session.workspaceId,
          employeeId: emp.id,
          kind: input.kind || "Salaire",
          amount,
          account: input.account || "Espèces",
          monthKey,
          paidAt: now,
          note: input.note?.trim() || null,
        },
        select: { id: true },
      });

      // Synchronisation automatique avec Gestion financière (Charge mensuelle)
      await tx.codLedgerEntry.create({
        data: {
          workspaceId: session.workspaceId,
          type: "CHARGE",
          direction: "DEBIT",
          category: "Salaires & Personnel",
          account: input.account || "Espèces",
          reference: `${input.kind.toUpperCase()}`,
          amount,
          cogs: 0,
          entryDate: now,
          note: `${input.kind} — ${emp.fullName} (${emp.roleTitle})${input.note?.trim() ? ` · ${input.note.trim()}` : ""}`,
        },
      });

      if (input.kind === "Salaire") {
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
            kind: input.kind,
            amount,
            account: input.account,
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
  const validItems = input.items.filter(
    (item) => item.employeeId && Number.isFinite(item.amount) && item.amount > 0
  );
  if (validItems.length === 0) {
    return { ok: false, error: "Aucune paie à régler." };
  }

  try {
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const account = input.account || "Espèces";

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
  const days = Number(input.days);
  if (!Number.isFinite(days) || days <= 0) {
    return { ok: false, error: "Le nombre de jours d'absence doit être supérieur à 0." };
  }

  try {
    const emp = await prisma.employee.findFirst({
      where: { id: input.employeeId, workspaceId: session.workspaceId },
      select: { id: true, fullName: true },
    });
    if (!emp) {
      return { ok: false, error: "Employé introuvable." };
    }

    const d = input.absenceDate ? new Date(input.absenceDate) : new Date();
    const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
    const monthKey = `${validDate.getFullYear()}-${String(validDate.getMonth() + 1).padStart(2, "0")}`;

    const created = await prisma.employeeAbsence.create({
      data: {
        workspaceId: session.workspaceId,
        employeeId: emp.id,
        days,
        absenceDate: validDate,
        monthKey,
        note: input.note?.trim() || null,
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
