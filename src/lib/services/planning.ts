import "server-only";
import type { PlanningEvent } from "@/components/rdv/planning";
import { couleurCollaborateur } from "@/lib/colors";
import { db } from "@/lib/db";
import { nomClient } from "@/lib/format";
import type { CurrentUser } from "@/lib/session";
import { parisVersUtc, utcVersParis } from "@/lib/time";

/**
 * Rendez-vous des jours [du, au[ (YYYY-MM-DD, heure de Paris), collaborateurs et couleurs : page Planning et
 * tableau de bord. Un mécanicien ne voit que son propre planning.
 */
export async function chargerPlanning(user: CurrentUser, du: string, au: string) {
  const seulementMoi = user.role === "MECANICIEN";
  const [rdvs, users] = await Promise.all([
    db.rendezVous.findMany({
      where: { ...(seulementMoi ? { userId: user.id } : {}), debut: { lt: parisVersUtc(`${au}T00:00`) }, fin: { gt: parisVersUtc(`${du}T00:00`) } },
      orderBy: { debut: "asc" },
      include: { client: { select: { type: true, firstName: true, lastName: true, companyName: true, email: true } }, vehicule: { select: { marque: true, modele: true, immatriculation: true } }, user: { select: { firstName: true, couleur: true } }, devis: { select: { numero: true } } },
    }),
    db.user.findMany({ where: { isActive: true, ...(seulementMoi ? { id: user.id } : {}) }, select: { id: true, firstName: true, lastName: true, couleur: true }, orderBy: { firstName: "asc" } }),
  ]);

  const events: PlanningEvent[] = rdvs.map((r) => ({
    id: r.id, debut: utcVersParis(r.debut), fin: utcVersParis(r.fin), userId: r.userId, collaborateur: r.user.firstName,
    clientId: r.clientId, clientNom: r.client ? nomClient(r.client) : null, clientEmail: seulementMoi || !r.client ? null : r.client.email, vehiculeId: r.vehiculeId,
    vehicule: r.vehicule ? `${r.vehicule.marque} ${r.vehicule.modele} · ${r.vehicule.immatriculation}` : null, motif: r.motif, devisId: r.devisId, devisNumero: r.devis?.numero ?? null, statut: r.statut,
  }));
  // Les collaborateurs inactifs qui portent encore des rendez-vous gardent leur couleur.
  const couleurs: Record<string, string> = Object.fromEntries([...rdvs.map((r) => [r.userId, couleurCollaborateur(r.userId, r.user.couleur)]), ...users.map((u) => [u.id, couleurCollaborateur(u.id, u.couleur)])]);
  const collaborateurs = users.map((u) => ({ id: u.id, nom: `${u.firstName} ${u.lastName}`, couleur: couleurs[u.id] }));
  return { events, couleurs, collaborateurs, seulementMoi };
}
