"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { ActionResult } from "@/lib/types/stock";

const MAX_LOGO_CHARS = 1_500_000; // ~1 Mo en base64

const companySettingsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Le nom de l'entreprise doit contenir au moins 2 caractères.")
    .max(150, "Nom trop long."),
  address: z.string().trim().max(300).optional().or(z.literal("")),
  phone: z.string().trim().max(50).optional().or(z.literal("")),
  email: z
    .string()
    .trim()
    .email("Adresse email invalide.")
    .max(120)
    .optional()
    .or(z.literal("")),
  rc: z.string().trim().max(60).optional().or(z.literal("")),
  nif: z.string().trim().max(60).optional().or(z.literal("")),
  nis: z.string().trim().max(60).optional().or(z.literal("")),
  ai: z.string().trim().max(60).optional().or(z.literal("")),
  defaultCurrency: z
    .string()
    .trim()
    .min(1, "La devise est obligatoire.")
    .max(10, "Devise trop longue."),
  defaultVatRate: z.coerce
    .number({ invalid_type_error: "Taux de TVA invalide." })
    .min(0, "La TVA ne peut pas être négative.")
    .max(100, "La TVA ne peut pas dépasser 100 %."),
  blPrefix: z
    .string()
    .trim()
    .min(1, "Le préfixe BL est obligatoire.")
    .max(12, "Préfixe trop long.")
    .regex(/^[A-Za-z0-9_-]+$/, "Préfixe BL : lettres, chiffres, - ou _ uniquement."),
  invoicePrefix: z
    .string()
    .trim()
    .min(1, "Le préfixe Facture est obligatoire.")
    .max(12, "Préfixe trop long.")
    .regex(/^[A-Za-z0-9_-]+$/, "Préfixe Facture : lettres, chiffres, - ou _ uniquement."),
  logo: z.string().nullable().optional(),
});

export async function updateCompanySettings(
  input: unknown
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = companySettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Paramètres invalides.",
    };
  }

  const data = parsed.data;
  if (data.logo) {
    if (
      !/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(data.logo) ||
      data.logo.length > MAX_LOGO_CHARS
    ) {
      return {
        ok: false,
        error:
          "Format de logo invalide ou trop volumineux (PNG/JPG/WEBP, 1 Mo maximum).",
      };
    }
  }

  try {
    await prisma.companySettings.upsert({
      where: { id: "default" },
      update: {
        name: data.name,
        address: data.address ?? "",
        phone: data.phone ?? "",
        email: data.email ?? "",
        rc: data.rc ?? "",
        nif: data.nif ?? "",
        nis: data.nis ?? "",
        ai: data.ai ?? "",
        defaultCurrency: data.defaultCurrency.toUpperCase(),
        defaultVatRate: data.defaultVatRate,
        blPrefix: data.blPrefix.toUpperCase(),
        invoicePrefix: data.invoicePrefix.toUpperCase(),
        ...(data.logo !== undefined ? { logo: data.logo || null } : {}),
      },
      create: {
        id: "default",
        name: data.name,
        address: data.address ?? "",
        phone: data.phone ?? "",
        email: data.email ?? "",
        rc: data.rc ?? "",
        nif: data.nif ?? "",
        nis: data.nis ?? "",
        ai: data.ai ?? "",
        defaultCurrency: data.defaultCurrency.toUpperCase(),
        defaultVatRate: data.defaultVatRate,
        blPrefix: data.blPrefix.toUpperCase(),
        invoicePrefix: data.invoicePrefix.toUpperCase(),
        logo: data.logo || null,
      },
    });

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/parametres");
    revalidatePath("/documents");
    return { ok: true, message: "Paramètres de l'entreprise enregistrés." };
  } catch (error) {
    console.error("[updateCompanySettings]", error);
    return {
      ok: false,
      error: "Erreur lors de l'enregistrement des paramètres.",
    };
  }
}

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Le mot de passe actuel est requis."),
    newPassword: z
      .string()
      .min(6, "Le nouveau mot de passe doit contenir au moins 6 caractères.")
      .max(100, "Mot de passe trop long."),
    confirmPassword: z.string().min(1, "Veuillez confirmer le mot de passe."),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "Les deux mots de passe ne correspondent pas.",
  });

export async function changeAdminPassword(
  input: unknown
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données invalides.",
    };
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: session.sub } });
    if (!user) {
      return { ok: false, error: "Compte administrateur introuvable." };
    }

    const matches = await bcrypt.compare(
      parsed.data.currentPassword,
      user.passwordHash
    );
    if (!matches) {
      return { ok: false, error: "Le mot de passe actuel est incorrect." };
    }

    const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    });

    return { ok: true, message: "Mot de passe administrateur mis à jour." };
  } catch (error) {
    console.error("[changeAdminPassword]", error);
    return {
      ok: false,
      error: "Erreur lors du changement de mot de passe.",
    };
  }
}
