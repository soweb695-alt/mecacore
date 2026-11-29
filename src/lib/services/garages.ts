import "server-only";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { CAMPAGNES_DEFAUT, CATEGORIES_PIECES_DEFAUT, HORAIRES_DEFAUT, MODELE_FICHE_CONTROLE_DEFAUT } from "@/lib/garage-defauts";
import { executerDansContexte, sansCloisonnement } from "@/lib/tenant";
import type { InscriptionInput } from "@/lib/validators/garages";

const BCRYPT_COST = 12;

/**
 * Nouveau garage (inscription publique ou Super Admin) : le garage, ses paramètres et réglages de départ (catégories
 * de pièces, modèle de fiche de contrôle, rappels de rendez-vous) et son premier administrateur, en une transaction.
 * 1 e-mail = 1 garage : une adresse déjà utilisée par un compte (de n'importe quel garage) est refusée.
 */
export async function creerGarage(input: InscriptionInput, { inscriptionPublique }: { inscriptionPublique: boolean }) {
  const deja = await sansCloisonnement(() => db.user.findUnique({ where: { email: input.adminEmail }, select: { id: true } }));
  if (deja) throw new ApiError(409, "Cette adresse e-mail est déjà utilisée par un compte MecaCore.", "EMAIL_UTILISE");
  const id = `g-${randomUUID()}`;
  const passwordHash = await bcrypt.hash(input.adminMotDePasse, BCRYPT_COST);
  // Contexte du nouveau garage : chaque ligne créée lui appartient (valeur par défaut de tenantId).
  await executerDansContexte({ tenantId: id, bypass: true }, () =>
    db.$transaction(async (tx) => {
      await tx.garage.create({ data: { id, nom: input.nomGarage, inscriptionPublique } });
      await tx.parametreGarage.create({
        data: { nomGarage: input.nomGarage, adresse: input.adresse, telephone: input.telephone, email: input.email, siret: input.siret, tvaNumber: input.tvaNumber, horaires: HORAIRES_DEFAUT },
      });
      await tx.categoriePiece.createMany({ data: CATEGORIES_PIECES_DEFAUT.map((libelle, position) => ({ libelle, position })) });
      for (const [position, c] of MODELE_FICHE_CONTROLE_DEFAUT.entries()) {
        await tx.categorieControle.create({ data: { libelle: c.libelle, typeStatuts: c.typeStatuts, position, points: { create: c.points.map((libelle, p) => ({ libelle, position: p })) } } });
      }
      await tx.campagne.createMany({ data: CAMPAGNES_DEFAUT });
      await tx.user.create({ data: { email: input.adminEmail, firstName: input.adminPrenom, lastName: input.adminNom, role: "ADMIN", passwordHash } });
    }),
  );
  return { id };
}

export interface GarageListe {
  id: string;
  nom: string;
  statut: "ACTIF" | "SUSPENDU";
  abonnement: "ESSAI" | "ACTIF" | "SUSPENDU";
  finEssai: string | null;
  inscriptionPublique: boolean;
  createdAt: string;
  utilisateurs: number;
  factures: number;
  administrateur: string | null;
}

/** Super Admin : tous les garages, avec quelques compteurs (aucune donnée de client, devis ou facture). */
export async function listerGarages(): Promise<GarageListe[]> {
  return sansCloisonnement(async () => {
    const [garages, users, factures, admins] = await Promise.all([
      db.garage.findMany({ orderBy: { createdAt: "asc" } }),
      db.user.groupBy({ by: ["tenantId"], _count: { _all: true } }),
      db.facture.groupBy({ by: ["tenantId"], where: { numero: { not: null } }, _count: { _all: true } }),
      db.user.findMany({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" }, select: { tenantId: true, email: true } }),
    ]);
    const nbUsers = new Map(users.map((u) => [u.tenantId, u._count._all]));
    const nbFactures = new Map(factures.map((f) => [f.tenantId, f._count._all]));
    const admin = new Map<string, string>();
    for (const a of admins) if (!admin.has(a.tenantId)) admin.set(a.tenantId, a.email);
    return garages.map((g) => ({
      id: g.id,
      nom: g.nom,
      statut: g.statut,
      abonnement: g.abonnement,
      finEssai: g.finEssai?.toISOString().slice(0, 10) ?? null,
      inscriptionPublique: g.inscriptionPublique,
      createdAt: g.createdAt.toISOString(),
      utilisateurs: nbUsers.get(g.id) ?? 0,
      factures: nbFactures.get(g.id) ?? 0,
      administrateur: admin.get(g.id) ?? null,
    }));
  });
}

/** Super Admin : suspendre / réactiver l'accès, statut d'abonnement et fin d'essai (préparation, sans paiement). */
export async function modifierGarage(id: string, input: { statut?: "ACTIF" | "SUSPENDU"; abonnement?: "ESSAI" | "ACTIF" | "SUSPENDU"; finEssai?: string | null }) {
  return sansCloisonnement(async () => {
    const g = await db.garage.findUnique({ where: { id }, select: { id: true } });
    if (!g) throw new ApiError(404, "Garage introuvable", "INTROUVABLE");
    await db.garage.update({
      where: { id },
      data: {
        ...(input.statut ? { statut: input.statut } : {}),
        ...(input.abonnement ? { abonnement: input.abonnement } : {}),
        ...(input.finEssai !== undefined ? { finEssai: input.finEssai ? new Date(`${input.finEssai}T12:00:00Z`) : null } : {}),
      },
    });
    return { id };
  });
}

/** Identifiants des factures émises d'un garage (export avant suppression). */
export async function facturesDuGarage(id: string): Promise<string[]> {
  return executerDansContexte({ tenantId: id, bypass: false }, async () => (await db.facture.findMany({ where: { numero: { not: null } }, select: { id: true } })).map((f) => f.id));
}

/**
 * Super Admin : suppression DÉFINITIVE d'un garage et de toutes ses données, après confirmation par son nom exact.
 * Les tables sont vidées dans l'ordre de leurs dépendances (lu dans PostgreSQL), dans une seule transaction.
 */
export async function supprimerGarage(id: string, confirmationNom: string) {
  const g = await sansCloisonnement(() => db.garage.findUnique({ where: { id }, select: { nom: true } }));
  if (!g) throw new ApiError(404, "Garage introuvable", "INTROUVABLE");
  if (confirmationNom.trim() !== g.nom.trim()) throw new ApiError(400, "Le nom saisi ne correspond pas au garage", "CONFIRMATION_INVALIDE");
  await executerDansContexte({ tenantId: id, bypass: true }, () =>
    db.$transaction(
      async (tx) => {
        const tables = (await tx.$queryRaw<{ table: string }[]>`
          SELECT table_name AS "table" FROM information_schema.columns
          WHERE table_schema = 'public' AND column_name = 'tenantId'`).map((t) => t.table);
        const liens = await tx.$queryRaw<{ enfant: string; parent: string }[]>`
          SELECT cl.relname AS enfant, pa.relname AS parent FROM pg_constraint c
          JOIN pg_class cl ON cl.oid = c.conrelid JOIN pg_class pa ON pa.oid = c.confrelid
          WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace AND cl.relname <> pa.relname`;
        // Ordre : une table n'est vidée qu'après toutes celles qui la référencent.
        const restantes = new Set(tables);
        const ordre: string[] = [];
        while (restantes.size) {
          const pret = [...restantes].find((t) => !liens.some((l) => l.parent === t && restantes.has(l.enfant)));
          if (!pret) throw new Error("Dépendances circulaires entre tables");
          ordre.push(pret);
          restantes.delete(pret);
        }
        for (const t of ordre) await tx.$executeRawUnsafe(`DELETE FROM "${t.replace(/"/g, "")}" WHERE "tenantId" = $1`, id);
        await tx.garage.delete({ where: { id } });
      },
      { timeout: 60_000 },
    ),
  );
  return { id };
}

/** Le rôle de connexion à la base contourne-t-il la Row-Level Security ? (superutilisateur ou BYPASSRLS) */
export async function protectionBaseActive(): Promise<boolean> {
  const r = await sansCloisonnement(() => db.$queryRaw<{ contourne: boolean }[]>`SELECT (rolsuper OR rolbypassrls) AS contourne FROM pg_roles WHERE rolname = current_user`);
  return r[0]?.contourne === false;
}
