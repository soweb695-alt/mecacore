import { ModifierClientButton } from "@/components/clients/modifier-client-button";
import type { Metadata } from "next";
import { RefsLecture } from "@/components/devis/refs-lecture";
import { sansReference } from "@/lib/composition";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DevisActions, LienDocument } from "@/components/devis/devis-actions";
import { DevisEditor } from "@/components/devis/devis-editor";
import { CreerFactureButton } from "@/components/factures/creer-facture-button";
import { EnvoiEmailButton } from "@/components/envoi-email-button";
import { ConfirmButton } from "@/components/confirm-button";
import { Trash2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { LABELS, StatusBadge, TONE_DEVIS } from "@/components/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { dateFR, eur, nomClient } from "@/lib/format";
import { can, canSeeMargins, canSeePurchasePrice } from "@/lib/permissions";
import { montantsLigne, prixTTCDepuisHT, round2 } from "@/lib/money";
import { groupesSections } from "@/lib/sections";
import { Fragment } from "react";
import { lireDevis, penuriesDevis } from "@/lib/services/devis";
import { montantRemise, tauxRemiseLigne } from "@/lib/remise";
import { tarifsActifs } from "@/lib/services/tarifs";
import { requirePage } from "@/lib/session";
import { jourParis } from "@/lib/time";

export const metadata: Metadata = { title: "Devis" };

export default async function DevisDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePage("read", "devis");
  const { id } = await params;
  const d = await lireDevis(id, user);
  if (!d) notFound();
  const marges = canSeeMargins(user);
  // Devis validé : encore modifiable tant que sa facture n'est pas émise (bon de livraison non livré, OR non facturé).
  const modifiableValide =
    d.statut === "VALIDE" && !d.facture?.numero && !(d.bonLivraison && (d.bonLivraison.statut === "LIVREE" || d.bonLivraison.factureId)) && d.ordre?.statut !== "FACTURE";
  const modifiable = (d.statut === "ENVOYE" || d.statut === "BROUILLON" || modifiableValide) && can(user, "update", "devis");
  const enAttente = d.statut === "ENVOYE" || d.statut === "BROUILLON";
  const [mecaniciens, tarifs, penuries] = await Promise.all([
    db.user.findMany({ where: { role: "MECANICIEN", isActive: true }, select: { id: true, firstName: true, lastName: true }, orderBy: { firstName: "asc" } }),
    modifiable ? tarifsActifs() : [],
    enAttente ? penuriesDevis(d.id) : [],
  ]);
  const ttc = prixTTCDepuisHT;

  const actions = (
    <>
      {d.ordre && <LienDocument href={`/ordres-reparation/${d.ordre.id}`} libelle={d.ordre.numero} />}
      {d.ordre && (d.ordre.statut === "A_TRAITER_MAGASIN" || d.ordre.statut === "FACTURE") && can(user, "create", "message") && (
        <EnvoiEmailButton label="Véhicule prêt" sujet="Véhicule prêt" url={`/api/ordres-reparation/${d.ordre.id}/vehicule-pret`} client={nomClient(d.client)} email={d.client.email} />
      )}
      {d.bonLivraison && can(user, "read", "bonLivraison") && <LienDocument href="/pieces-livraisons?onglet=livraisons" libelle={`${d.bonLivraison.numero} (${LABELS.statutBL[d.bonLivraison.statut].toLowerCase()})`} />}
      {d.facture && can(user, "read", "facture") && (
        <Link href={`/factures/${d.facture.id}`} className="inline-flex h-9 items-center rounded-lg border px-3.5 text-sm font-medium hover:bg-muted">
          {d.facture.numero ?? "Facture brouillon"}
        </Link>
      )}
      <DevisActions
        id={d.id}
        statut={d.statut}
        type={d.type}
        mecaniciens={mecaniciens.map((m) => ({ id: m.id, nom: `${m.firstName} ${m.lastName}` }))}
        droits={{ valider: can(user, "validate", "devis"), rouvrir: can(user, "delete", "devis"), modifier: can(user, "update", "devis") }}
        clientEmail={d.client.email}
        clientNom={nomClient(d.client)}
        jourParDefaut={jourParis()}
        penuries={penuries}
        priseEnCompteSeuil={d.priseEnCompteSeuil}
      />
      {d.statut === "BROUILLON" && can(user, "update", "devis") && (
        <ConfirmButton label="Supprimer le brouillon" title="Supprimer ce brouillon ?" description="Le brouillon est supprimé définitivement (son numéro n'est pas réutilisé). S'il venait d'un devis à traiter, la demande revient dans « À traiter »." url={`/api/devis/${d.id}`} success="Brouillon supprimé" variant="outline" size="default" redirectTo="/devis?onglet=brouillons">
          <Trash2 aria-hidden />
        </ConfirmButton>
      )}
      {d.statut === "VALIDE" && !d.facture && !d.bonLivraison?.factureId && can(user, "create", "facture") && <CreerFactureButton devisId={d.id} totaux={d.totauxAvantRemise} remise={d.remise} />}
    </>
  );

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {d.numero}
            <StatusBadge tone={TONE_DEVIS[d.statut]}>{LABELS.statutDevis[d.statut]}</StatusBadge>
          </span>
        }
        description={
          <>
            {`${nomClient(d.client)} · créé le ${dateFR(d.dateCreation)} par ${d.auteur} · valable jusqu'au ${dateFR(d.dateValidite)}`}
            {can(user, "update", "client") && <ModifierClientButton clientId={d.client.id} size="xs" />}
          </>
        }
        actions={actions}
      />
      {d.statut === "REJETE" && d.motifRejet && (
        <p role="note" className="mb-4 rounded-lg bg-danger-bg px-4 py-3 text-sm text-destructive">
          Motif du rejet : {d.motifRejet}
        </p>
      )}
      {modifiable ? (
        <DevisEditor
          voirMarges={marges}
          voirAchat={canSeePurchasePrice(user)}
          statut={d.statut as "BROUILLON" | "ENVOYE" | "VALIDE"}
          tarifs={tarifs}
          initial={{
            id: d.id,
            type: d.type,
            client: { id: d.client.id, type: d.client.type, nom: nomClient(d.client), discountRate: Number(d.client.discountRate) },
            vehicule: d.vehicule
              ? { id: d.vehicule.id, clientId: d.vehicule.clientId, immatriculation: d.vehicule.immatriculation, marque: d.vehicule.marque, modele: d.vehicule.modele, vin: d.vehicule.vin, kilometrage: d.vehicule.kilometrage, prochainCT: d.vehicule.prochainCT ? d.vehicule.prochainCT.toISOString().slice(0, 10) : null }
              : null,
            kilometrage: d.kilometrage ?? d.vehicule?.kilometrage ?? null,
            prochainCT: d.vehicule?.prochainCT ? d.vehicule.prochainCT.toISOString().slice(0, 10) : "",
            dateValidite: d.dateValidite.toISOString().slice(0, 10),
            priseEnCompteSeuil: d.priseEnCompteSeuil,
            remise: d.remise,
            lignes: d.lignes.map((l) => ({
              type: l.type,
              // La référence a sa colonne : retirée de la désignation si elle y figure (« Plaquettes (PLQ-1) »).
              designation: l.reference ? sansReference(l.designation, l.reference) : l.designation,
              description: l.description ?? "",
              section: l.section,
              quantite: String(l.quantite),
              prixUnitaireHT: String(l.prixUnitaireHT),
              prixUnitaireTTC: l.prixUnitaireTTC,
              tvaRate: String(l.tvaRate),
              pieceId: l.pieceId,
              reference: l.reference,
              tarifId: l.tarifId,
              piecesComprises: l.piecesComprises,
              piecesDescriptif: l.piecesDescriptif.map((p) => ({ pieceId: p.pieceId, reference: p.reference, nom: p.nom, quantite: p.quantite })),
              stock: l.stock,
              seuilAlerte: l.seuilAlerte,
              prixAchatHT: l.prixAchatHT,
              // Sans prix catalogue enregistré : si aucune remise n'existait, le prix actuel est le prix catalogue.
              prixCatalogueHT: l.prixCatalogueHT ?? (l.type === "PIECE" && l.pieceId && d.remisePro === 0 ? l.prixUnitaireHT : null),
              prixManuel: (l.prixCatalogueHT ?? (l.type === "PIECE" && l.pieceId && d.remisePro === 0 ? l.prixUnitaireHT : null)) === null || l.type !== "PIECE" || !l.pieceId,
            })),
          }}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{d.vehicule ? `${d.vehicule.marque} ${d.vehicule.modele} · ${d.vehicule.immatriculation}` : "Vente de pièces"}{d.kilometrage != null && <span className="ml-3 text-sm font-normal text-muted-foreground">{d.kilometrage.toLocaleString("fr-FR")} km</span>}</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Désignation</TableHead>
                  <TableHead>Réf.</TableHead>
                  <TableHead className="text-right">Qté</TableHead>
                  <TableHead className="text-right">PU TTC</TableHead>
                  <TableHead className="text-right">TVA</TableHead>
                  <TableHead className="text-right">Total TTC</TableHead>
                  {marges && <TableHead className="text-right">Marge HT</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {groupesSections(d.lignes).map((g, gi) => (
                  <Fragment key={gi}>
                  {g.titre && (
                    <TableRow className="bg-muted/60 shadow-[inset_3px_0_0_var(--primary)] hover:bg-muted/60">
                      <TableCell colSpan={marges ? 7 : 6} className="text-xs font-bold uppercase tracking-wide">
                        {g.titre}
                      </TableCell>
                    </TableRow>
                  )}
                {g.lignes.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell>
                      {l.reference ? sansReference(l.designation, l.reference) : l.designation}
                      {l.description && <div className="whitespace-pre-line text-xs text-muted-foreground">{l.description}</div>}
                      <div className="text-xs text-muted-foreground">{LABELS.typeLigne[l.type]}</div>
                      {l.prixCatalogueHT !== null && tauxRemiseLigne({ prixUnitaireHT: l.prixUnitaireHT, prixCatalogueHT: l.prixCatalogueHT }) > 0 && (
                        <div className="text-xs text-success">
                          Catalogue {eur(ttc(l.prixCatalogueHT, l.tvaRate))} TTC · remise pro {tauxRemiseLigne({ prixUnitaireHT: l.prixUnitaireHT, prixCatalogueHT: l.prixCatalogueHT })} %
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="align-top">
                      <RefsLecture reference={l.type === "PIECE" ? l.reference : null} pieces={[...l.piecesComprises, ...l.piecesDescriptif]} quantiteLigne={l.quantite} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{l.quantite}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {eur(l.prixUnitaireTTC)}
                      <div className="text-xs text-muted-foreground">{eur(l.prixUnitaireHT)} HT</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{l.tvaRate} %</TableCell>
                    <TableCell className="text-right tabular-nums">{eur(montantsLigne(l).totalTTC)}</TableCell>
                    {marges && <TableCell className="text-right tabular-nums text-muted-foreground">{l.margeHT !== undefined ? eur(l.margeHT) : "–"}</TableCell>}
                  </TableRow>
                ))}
                  {g.titre && (
                    <TableRow className="border-b-2 border-foreground hover:bg-transparent">
                      <TableCell colSpan={5} className="text-right font-semibold">
                        Total {g.titre}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {eur(round2(g.lignes.reduce((n, l) => n + montantsLigne(l).totalTTC, 0)))}
                        <div className="text-xs font-normal text-muted-foreground">{eur(round2(g.lignes.reduce((n, l) => n + montantsLigne(l).totalHT, 0)))} HT</div>
                      </TableCell>
                      {marges && <TableCell />}
                    </TableRow>
                  )}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
            <div className="ml-auto mt-4 w-80 space-y-1.5 text-sm">
              {d.remisePro > 0 && (
                <p className="text-xs text-success">
                  Remise professionnelle de {d.remisePro} % déduite sur les pièces ({eur(montantRemise(d.lignes))} HT).
                </p>
              )}
              {d.remise && (
                <>
                  <div className="flex justify-between"><span className="text-muted-foreground">Total TTC avant remise</span><span className="tabular-nums">{eur(d.totauxAvantRemise.totalTTC)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Remise {d.remise.type === "POURCENT" ? `${d.remise.valeur.toLocaleString("fr-FR")} %` : ""} (sur {d.remise.base})</span><span className="tabular-nums">− {eur(d.remiseMontant)}</span></div>
                </>
              )}
              <div className="flex justify-between"><span className="text-muted-foreground">Total HT</span><span className="tabular-nums">{eur(d.totalHT)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">TVA</span><span className="tabular-nums">{eur(d.totalTVA)}</span></div>
              <div className="flex justify-between border-t pt-2 text-lg font-semibold"><span>Total TTC</span><span className="tabular-nums">{eur(d.totalTTC)}</span></div>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}
