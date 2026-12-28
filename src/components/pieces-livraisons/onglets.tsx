import { Plus } from "lucide-react";
import Link from "next/link";
import { ActionPreparation } from "@/components/bl/imprimer-preparation";
import { BonCommandeForm, BonLivraisonForm } from "@/components/bl/forms";
import { BonsLivraisonTable } from "@/components/bl/bons-livraison-table";
import { FormDialog } from "@/components/forms/form-dialog";
import { PiecesACommanderTable } from "@/components/pieces-livraisons/pieces-a-commander";
import { RetoursTable } from "@/components/retours/columns";
import { RetourForm } from "@/components/retours/retour-form";
import { LABELS, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { dateFR, eur, heureFR, nomClient } from "@/lib/format";
import { can, type PermissionUser } from "@/lib/permissions";
import { piecesAPreparer, type APreparer } from "@/lib/services/a-preparer";
import { listerPiecesACommander } from "@/lib/services/bl";
import { filtreRetours } from "@/lib/services/retours";
import { ajouterJoursStr, jourParis } from "@/lib/time";
import { lireTri } from "@/lib/tri";
import { cn } from "@/lib/utils";
import { retourListQuery } from "@/lib/validators/retour";

type Sp = Record<string, string | undefined>;

/** Onglet « Pièces à commander » : une ligne par pièce ; « Voir les pièces reçues » pour l'historique. */
export async function OngletCommander({
  user,
  sp,
}: {
  user: PermissionUser;
  sp: Sp;
}) {
  const recues = sp.recues === "1";
  const lignes = await listerPiecesACommander({ recues });
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>
          {recues ? "Pièces reçues (100 dernières)" : "Pièces à commander"}
        </CardTitle>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={
              recues
                ? "/pieces-livraisons?onglet=commander"
                : "/pieces-livraisons?onglet=commander&recues=1"
            }
            className="text-sm text-link hover:underline"
          >
            {recues ? "← Pièces à commander" : "Voir les pièces reçues"}
          </Link>
          {!recues && can(user, "create", "bonCommande") && (
            <FormDialog
              title="Nouvelles pièces à commander"
              trigger={
                <Button size="sm">
                  <Plus aria-hidden />
                  Nouveau
                </Button>
              }
            >
              <BonCommandeForm />
            </FormDialog>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {recues ? (
          lignes.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Aucune pièce reçue.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Pièce</th>
                    <th className="px-3 py-2 text-right font-medium">Qté</th>
                    <th className="px-3 py-2 font-medium">Fournisseur</th>
                    <th className="px-3 py-2 font-medium">Commande</th>
                    <th className="px-3 py-2 font-medium">Reçue le</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {lignes.map((l) => (
                    <tr key={l.id}>
                      <td className="px-3 py-2.5">
                        <b className="font-mono text-xs">{l.piece.reference}</b>{" "}
                        {l.piece.nom}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {l.quantite}
                      </td>
                      <td className="px-3 py-2.5">
                        {l.bonCommande.fournisseur}
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">
                        {l.bonCommande.numero}
                      </td>
                      <td className="px-3 py-2.5">
                        {l.recueLe ? dateFR(l.recueLe) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <PiecesACommanderTable
            edit={can(user, "update", "bonCommande")}
            rows={lignes.map((l) => ({
              id: l.id,
              bonCommandeId: l.bonCommande.id,
              numero: l.bonCommande.numero,
              automatique: l.bonCommande.automatique,
              fournisseur: l.bonCommande.fournisseur,
              pieceId: l.piece.id,
              reference: l.piece.reference,
              nom: l.piece.nom,
              quantite: l.quantite - l.quantiteRecue,
              commandee: !!l.commandeeLe,
              livraison: l.livraisonPrevue
                ? l.livraisonPrevue.toISOString().slice(0, 10)
                : null,
            }))}
          />
        )}
      </CardContent>
    </Card>
  );
}

/** « Demain 09:00 » (rouge : aujourd'hui ou demain), « mer. 23/12 » (orange : dans les 3 jours), sinon gris. */
function quand(d: Date | null, avecHeure: boolean, aujourdhui: string) {
  if (!d) return { texte: "Sans date", ton: "bg-muted text-muted-foreground" };
  const jour = jourParis(d);
  const heure = avecHeure ? ` ${heureFR(d)}` : "";
  if (jour < aujourdhui)
    return {
      texte: `En retard${heure}`,
      ton: "bg-destructive/10 text-destructive",
    };
  if (jour <= ajouterJoursStr(aujourdhui, 1))
    return {
      texte: `${jour === aujourdhui ? "Aujourd'hui" : "Demain"}${heure}`,
      ton: "bg-destructive/10 text-destructive",
    };
  const libelle = `${new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" }).format(d)}${heure}`;
  return {
    texte: libelle,
    ton:
      jour <= ajouterJoursStr(aujourdhui, 3)
        ? "bg-warning/15 text-warning"
        : "bg-muted text-muted-foreground",
  };
}

function Colonne({
  titre,
  lignes,
  type,
  aujourdhui,
}: {
  titre: string;
  lignes: APreparer[];
  type: "OR" | "BL";
  aujourdhui: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {titre}{" "}
          <span className="ml-1 rounded-full bg-muted px-2 text-xs font-bold tabular-nums">
            {lignes.length}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="divide-y">
        {lignes.length === 0 && (
          <p className="py-3 text-sm text-muted-foreground">Rien à préparer.</p>
        )}
        {lignes.map((l) => {
          const q = quand(l.pour, type === "OR", aujourdhui);
          const manque = l.pieces.reduce((s, p) => s + p.manque, 0);
          return (
            <div
              key={l.id}
              className="flex flex-wrap items-start gap-3 py-3 text-sm"
            >
              <span
                className={cn(
                  "mt-0.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold",
                  q.ton,
                )}
              >
                {q.texte}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {[l.client, l.vehicule].filter(Boolean).join(" · ")}{" "}
                  <Link
                    href={
                      type === "OR"
                        ? `/ordres-reparation/${l.id}`
                        : "/pieces-livraisons?onglet=livraisons"
                    }
                    className="text-xs font-normal text-link hover:underline"
                  >
                    {l.numero}
                  </Link>
                </div>
                <div className="text-muted-foreground">
                  {l.pieces.map((p, i) => (
                    <span key={i}>
                      {i > 0 && ", "}
                      {p.reference ? (
                        <b className="font-mono text-xs text-foreground">
                          {p.reference}
                        </b>
                      ) : null}{" "}
                      {p.nom} ×{p.quantite}
                    </span>
                  ))}
                </div>
                {manque > 0 && (
                  <span className="mt-1 inline-block rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive">
                    {manque} manque{manque > 1 ? "nt" : ""} au stock
                  </span>
                )}
                {l.imprimeLe && (
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Imprimé le{" "}
                    {new Intl.DateTimeFormat("fr-FR", {
                      dateStyle: "short",
                      timeStyle: "short",
                      timeZone: "Europe/Paris",
                    }).format(l.imprimeLe)}
                  </span>
                )}
              </div>
              {l.statut === "EN_COURS" ? (
                <StatusBadge tone="warn">En cours de préparation</StatusBadge>
              ) : (
                <StatusBadge tone="neutral">À préparer</StatusBadge>
              )}
              <ActionPreparation
                type={type}
                id={l.id}
                libelle={`${l.numero} · ${l.client}`}
              />
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

/** Onglet « Pièces à préparer » : Mécanique (OR) à gauche, Vente de pièces (BL) à droite. */
export async function OngletPreparer() {
  const { mecanique, vente } = await piecesAPreparer();
  const aujourdhui = jourParis();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Colonne
        titre="Mécanique (rendez-vous)"
        lignes={mecanique}
        type="OR"
        aujourdhui={aujourdhui}
      />
      <Colonne
        titre="Vente de pièces (remise au client)"
        lignes={vente}
        type="BL"
        aujourdhui={aujourdhui}
      />
    </div>
  );
}

/** Onglet « Bons de livraison ». */
export async function OngletLivraisons({ user }: { user: PermissionUser }) {
  const bls = await db.bonLivraison.findMany({
    orderBy: { createdAt: "desc" },
    take: 300,
    include: {
      client: {
        select: {
          type: true,
          firstName: true,
          lastName: true,
          companyName: true,
          email: true,
          anonymiseLe: true,
        },
      },
      devis: { select: { id: true, numero: true } },
      facture: { select: { id: true, numero: true } },
      lignes: true,
    },
  });
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>
          Bons de livraison{" "}
          <span className="text-xs font-normal text-muted-foreground">
            ({bls.filter((b) => b.statut === "EN_ATTENTE").length} en attente ·{" "}
            {bls.filter((b) => b.statut === "PRETE").length} à retirer)
          </span>
        </CardTitle>
        {can(user, "create", "bonLivraison") && (
          <FormDialog
            title="Nouveau bon de livraison"
            trigger={
              <Button size="sm">
                <Plus aria-hidden />
                Nouveau
              </Button>
            }
          >
            <BonLivraisonForm />
          </FormDialog>
        )}
      </CardHeader>
      <CardContent>
        <BonsLivraisonTable
          peutModifier={can(user, "update", "bonLivraison")}
          peutFacturer={can(user, "create", "facture")}
          rows={bls.map((b) => ({
            id: b.id,
            numero: b.numero,
            clientId: b.clientId,
            clientNom: b.client ? nomClient(b.client) : "–",
            clientEmail: b.client?.anonymiseLe
              ? null
              : (b.client?.email ?? null),
            devis: b.devis,
            facture: b.facture
              ? { id: b.facture.id, numero: b.facture.numero ?? "Brouillon" }
              : null,
            pieces: b.lignes.map((l) => ({
              designation: l.designation || "Pièce",
              quantite: l.quantite,
            })),
            date: b.dateLivraison.toISOString(),
            statut: b.statut,
          }))}
        />
      </CardContent>
    </Card>
  );
}

const TAILLE = 25;

/** Onglet « Retours et consignes ». */
export async function OngletRetours({
  user,
  sp,
}: {
  user: PermissionUser;
  sp: Sp;
}) {
  const parsed = retourListQuery.safeParse({
    q: sp.q || undefined,
    type: sp.type || undefined,
    statut: sp.statut || undefined,
    clientId: sp.clientId || undefined,
    ordreId: sp.ordreId || undefined,
    page: sp.page ?? 1,
  });
  const query = parsed.success ? parsed.data : { page: 1 };
  const where = filtreRetours(query);
  const ouverts = {
    statut: {
      in: ["EN_ATTENTE", "RENVOYEE_FOURNISSEUR"] as (
        | "EN_ATTENTE"
        | "RENVOYEE_FOURNISSEUR"
      )[],
    },
  };
  const tri = lireTri<Prisma.RetourPieceOrderByWithRelationInput[]>(
    sp,
    {
      numero: (o) => [{ numero: o }],
      type: (o) => [{ type: o }, { dateEntree: "desc" }],
      designation: (o) => [{ designation: o }],
      dateEntree: (o) => [{ dateEntree: o }],
      consigneHT: (o) => [{ montantConsigneHT: { sort: o, nulls: "last" } }],
      statut: (o) => [{ statut: o }, { dateEntree: "desc" }],
    },
    [{ dateEntree: "desc" }],
  );
  const [total, items, enAttente, consignes] = await Promise.all([
    db.retourPiece.count({ where }),
    db.retourPiece.findMany({
      where,
      orderBy: tri.orderBy,
      skip: (query.page - 1) * TAILLE,
      take: TAILLE,
      include: {
        client: {
          select: {
            id: true,
            type: true,
            firstName: true,
            lastName: true,
            companyName: true,
          },
        },
        ordre: { select: { id: true, numero: true } },
        piece: { select: { id: true, reference: true, nom: true } },
      },
    }),
    db.retourPiece.count({ where: { statut: "EN_ATTENTE" } }),
    db.retourPiece.findMany({
      where: { type: "CONSIGNE", ...ouverts },
      select: { montantConsigneHT: true, quantite: true },
    }),
  ]);
  const aRecuperer = consignes.reduce(
    (s, c) => s + Number(c.montantConsigneHT ?? 0) * c.quantite,
    0,
  );
  const peutCreer = can(user, "create", "retour");
  const peutModifier = can(user, "update", "retour");
  const peutSupprimer = can(user, "delete", "retour");
  const aujourdhui = jourParis();

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {enAttente} en attente de traitement ·{" "}
          {eur(Math.round(aRecuperer * 100) / 100)} HT de consignes à récupérer
          auprès des fournisseurs
        </p>
        {peutCreer && (
          <FormDialog
            title="Nouveau retour ou consigne"
            wide
            trigger={
              <Button>
                <Plus aria-hidden />
                Nouveau retour
              </Button>
            }
          >
            <RetourForm aujourdhui={aujourdhui} />
          </FormDialog>
        )}
      </div>
      <form method="get" className="mb-4 flex flex-wrap gap-2.5">
        <input type="hidden" name="onglet" value="retours" />
        <Input
          name="q"
          defaultValue={sp.q}
          placeholder="N°, pièce, référence, client, OR…"
          aria-label="Rechercher un retour"
          className="w-80"
          maxLength={100}
        />
        <NativeSelect
          name="type"
          defaultValue={sp.type ?? ""}
          aria-label="Type"
          className="w-56"
        >
          <option value="">Tous les types</option>
          {Object.entries(LABELS.typeRetour).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          name="statut"
          defaultValue={sp.statut ?? ""}
          aria-label="Statut"
          className="w-52"
        >
          <option value="">Tous les statuts</option>
          {Object.entries(LABELS.statutRetour).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </NativeSelect>
        {sp.clientId && (
          <input type="hidden" name="clientId" value={sp.clientId} />
        )}
        {sp.ordreId && (
          <input type="hidden" name="ordreId" value={sp.ordreId} />
        )}
        <Button type="submit" variant="outline">
          Filtrer
        </Button>
      </form>
      <Card className="p-2">
        <RetoursTable
          peutModifier={peutModifier}
          peutSupprimer={peutSupprimer}
          aujourdhui={aujourdhui}
          serveur={{
            page: query.page,
            pages: Math.max(1, Math.ceil(total / TAILLE)),
            total,
            tri: tri.tri,
            ordre: tri.ordre,
          }}
          rows={items.map((r) => ({
            id: r.id,
            numero: r.numero,
            type: r.type,
            designation: r.designation,
            detail:
              [r.reference && `Réf. ${r.reference}`, r.fournisseur]
                .filter(Boolean)
                .join(" · ") || null,
            notes: r.notes,
            quantite: r.quantite,
            client: r.client
              ? { id: r.client.id, nom: nomClient(r.client) }
              : null,
            ordre: r.ordre,
            dateEntree: r.dateEntree.toISOString(),
            dateTraitement: r.dateTraitement
              ? r.dateTraitement.toISOString()
              : null,
            consigneHT:
              r.montantConsigneHT !== null ? Number(r.montantConsigneHT) : null,
            statut: r.statut,
            formulaire: {
              id: r.id,
              type: r.type,
              statut: r.statut,
              designation: r.designation,
              reference: r.reference ?? "",
              quantite: r.quantite,
              montantConsigneHT:
                r.montantConsigneHT !== null
                  ? Number(r.montantConsigneHT)
                  : null,
              fournisseur: r.fournisseur ?? "",
              notes: r.notes ?? "",
              dateEntree: r.dateEntree.toISOString().slice(0, 10),
              client: r.client
                ? { id: r.client.id, nom: nomClient(r.client) }
                : null,
              ordre: r.ordre,
              piece: r.piece
                ? {
                    id: r.piece.id,
                    libelle: `${r.piece.nom} (${r.piece.reference})`,
                  }
                : null,
            },
          }))}
        />
      </Card>
    </>
  );
}
