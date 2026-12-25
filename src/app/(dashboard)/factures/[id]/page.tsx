import { ModifierClientButton } from "@/components/clients/modifier-client-button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Ban, CreditCard, FileDown, Send } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { CreerAvoirButton, UtiliserAvoir } from "@/components/factures/avoirs";
import { FactureForm } from "@/components/factures/facture-form";
import { ModePaiementSelect } from "@/components/factures/mode-paiement-select";
import { PaiementForm } from "@/components/factures/paiement-form";
import { FormDialog } from "@/components/forms/form-dialog";
import { PageHeader } from "@/components/page-header";
import { LABELS, StatusBadge, TONE_FACTURE } from "@/components/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { dateFR, eur, nomClient } from "@/lib/format";
import { RefsLecture } from "@/components/devis/refs-lecture";
import { lireComposition, sansReference } from "@/lib/composition";
import { round2 } from "@/lib/money";
import { groupesSections } from "@/lib/sections";
import { Fragment } from "react";
import { can, canSeeMargins } from "@/lib/permissions";
import { avoirsDisponibles, lignesAvoirables } from "@/lib/services/avoirs";
import { rafraichirStatuts } from "@/lib/services/factures";
import { montantRemise, tauxRemiseLigne } from "@/lib/remise";
import { tarifsActifs } from "@/lib/services/tarifs";
import { requirePage } from "@/lib/session";
import { cn } from "@/lib/utils";
import { garageCourant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Facture" };

export default async function FactureDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePage("read", "facture");
  const { id } = await params;
  await rafraichirStatuts();
  const f = await db.facture.findUnique({
    where: { id },
    include: { client: true, lignes: { orderBy: { position: "asc" } }, paiements: { orderBy: { datePaiement: "asc" } }, devis: { select: { id: true, numero: true, ordre: { select: { id: true, numero: true } } } }, bonsLivraison: { select: { id: true, numero: true }, orderBy: { numero: "asc" } } },
  });
  if (!f) notFound();
  // Mode de règlement prévu (un avoir n'est jamais un mode prévu).
  const modePrevu = f.modePaiement && f.modePaiement !== "AVOIR" ? f.modePaiement : "";
  // Référence des pièces du stock (colonne « Réf. ») : la ligne de facture garde seulement l'identifiant de la pièce.
  const refsPieces = new Map((await db.piece.findMany({ where: { id: { in: f.lignes.flatMap((l) => (l.pieceId ? [l.pieceId] : [])) } }, select: { id: true, reference: true } })).map((p) => [p.id, p.reference]));
  const refPiece = (l: { pieceId: string | null }) => (l.pieceId ? (refsPieces.get(l.pieceId) ?? null) : null);

  // Brouillon (fin d'OR, ou facture enregistrée en brouillon) : lignes modifiables, aperçu PDF, puis émission (numéro attribué à ce moment).
  if (f.statut === "BROUILLON") {
    const pieces = await db.piece.findMany({ where: { id: { in: f.lignes.flatMap((l) => (l.pieceId ? [l.pieceId] : [])) } }, select: { id: true, stock: true } });
    const stock = new Map(pieces.map((p) => [p.id, p.stock]));
    const remisePct = f.client.type === "PRO" ? Number(f.client.discountRate) : 0;
    return (
      <>
        <PageHeader
          title={
            <span className="flex items-center gap-3">
              Facture à émettre
              <StatusBadge tone={TONE_FACTURE[f.statut]}>{LABELS.statutFacture[f.statut]}</StatusBadge>
            </span>
          }
          description={
            <>
              {nomClient(f.client)}
              {can(user, "update", "client") && <ModifierClientButton clientId={f.clientId} avecAdresse size="xs" />}
              {f.devis?.ordre && (
                <>
                  {" "}· préparée à la fin de{" "}
                  <Link href={`/ordres-reparation/${f.devis.ordre.id}`} className="hover:underline">
                    {f.devis.ordre.numero}
                  </Link>
                </>
              )}
              {f.kilometrage != null && <> · {f.kilometrage.toLocaleString("fr-FR")} km</>} · le numéro est attribué à l&apos;émission
            </>
          }
          actions={
            can(user, "update", "facture") && (
              <ConfirmButton
                label="Supprimer le brouillon"
                title="Supprimer ce brouillon ?"
                description="Le brouillon est supprimé définitivement. Aucun numéro de facture n'a été attribué et le stock n'a pas bougé ; ses bons de livraison ou son devis pourront être facturés à nouveau."
                url={`/api/factures/${f.id}`}
                method="DELETE"
                success="Brouillon supprimé"
                variant="outline"
                size="default"
                redirectTo="/factures"
              />
            )
          }
        />
        {can(user, "update", "facture") ? (
          <FactureForm
            echeanceParDefaut={f.dateEcheance.toISOString().slice(0, 10)}
            tarifs={await tarifsActifs()}
            brouillon={{
              id: f.id,
              client: { id: f.clientId, nom: nomClient(f.client), pro: f.client.type === "PRO", remisePct },
              options: {
                valeur: Number(f.remiseGlobaleValeur) > 0 ? String(Number(f.remiseGlobaleValeur)) : "",
                type: f.remiseGlobaleType ?? "POURCENT",
                base: f.remiseGlobaleBase ?? "HT",
                mode: modePrevu,
              },
              lignes: f.lignes.map((l) => ({
                id: l.id,
                type: l.type,
                designation: refPiece(l) ? sansReference(l.designation, refPiece(l)!) : l.designation,
                reference: refPiece(l),
                description: l.description ?? "",
                section: l.section,
                quantite: String(Number(l.quantite)),
                prixUnitaireHT: String(Number(l.prixUnitaireHT)),
                prixUnitaireTTC: l.prixUnitaireTTC !== null ? Number(l.prixUnitaireTTC) : null,
                tvaRate: String(Number(l.tvaRate)),
                pieceId: l.pieceId,
                stock: l.pieceId ? (stock.get(l.pieceId) ?? null) : null,
                prixCatalogueHT: l.prixCatalogueHT !== null ? Number(l.prixCatalogueHT) : null,
                piecesTarif: lireComposition(l.composition)
                  .filter((p) => !p.descriptif)
                  .map((p) => ({ reference: p.reference, nom: p.nom, quantite: p.quantite })),
                piecesDescriptif: lireComposition(l.composition)
                  .filter((p) => p.descriptif)
                  .map((p) => ({ pieceId: p.pieceId, reference: p.reference, nom: p.nom, quantite: p.quantite })),
              })),
            }}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Cette facture n&apos;est pas encore émise.</p>
        )}
      </>
    );
  }
  const banque = await db.parametreGarage.findUnique({ where: { tenantId: await garageCourant() }, select: { iban: true, bic: true } });
  const iban = !!banque?.iban && !!banque.bic;
  const marges = canSeeMargins(user);
  const total = Number(f.totalTTC);
  const paye = Number(f.montantPaye);
  const reste = round2(total - paye);
  const pct = total > 0 ? Math.min(100, Math.round((paye / total) * 100)) : 0;
  const peutPayer = can(user, "create", "paiement") && f.statut !== "ANNULEE" && reste > 0;
  // Avoirs : ceux de cette facture, les lignes encore reprenables, et les avoirs « à déduire » du client.
  const [avoirs, avoirables, disponibles] = await Promise.all([
    db.avoir.findMany({ where: { factureId: f.id }, orderBy: { dateEmission: "asc" }, select: { id: true, numero: true, totalTTC: true, remboursement: true, montantUtilise: true, dateEmission: true } }),
    can(user, "create", "facture") && f.statut !== "ANNULEE" ? lignesAvoirables(f.id) : Promise.resolve([]),
    peutPayer ? avoirsDisponibles(f.clientId) : Promise.resolve([]),
  ]);
  const ratioRemise = f.totalHTAvantRemise !== null && Number(f.totalHTAvantRemise) > 0 ? Number(f.totalHT) / Number(f.totalHTAvantRemise) : 1;

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {f.numero}
            <StatusBadge tone={TONE_FACTURE[f.statut]}>{LABELS.statutFacture[f.statut]}</StatusBadge>
          </span>
        }
        description={
          <>
            <Link href={`/clients/${f.clientId}`} className="hover:underline">
              {nomClient(f.client)}
            </Link>{" "}
            {can(user, "update", "client") && (
              <ModifierClientButton clientId={f.clientId} avecAdresse size="xs" note="Cette facture est émise : elle garde les coordonnées du client du jour de son émission. La modification vaut pour les prochains documents." />
            )}{" "}
            · {f.devis ? (
              <>
                depuis{" "}
                <Link href={`/devis/${f.devis.id}`} className="hover:underline">
                  {f.devis.numero}
                </Link>
              </>
            ) : f.bonsLivraison.length > 0 ? (
              <>regroupe {f.bonsLivraison.map((b) => b.numero).join(", ")}</>
            ) : (
              <>saisie manuelle</>
            )}{" "}
            · émise le {dateFR(f.dateEmission)} · échéance le {dateFR(f.dateEcheance)}
          </>
        }
        actions={
          <>
            <a href={`/api/factures/${f.id}/pdf`} target="_blank" rel="noopener" className={cn(buttonVariants({ variant: "outline" }))}>
              <FileDown aria-hidden />
              PDF
            </a>
            {avoirables.length > 0 && <CreerAvoirButton factureId={f.id} numero={f.numero ?? ""} lignes={avoirables} ratioRemise={ratioRemise} />}
            {can(user, "delete", "facture") && f.statut !== "ANNULEE" && paye === 0 && (
              <ConfirmButton label="Annuler la facture" title="Annuler cette facture ?" description="La facture passera au statut Annulée. Cette action est définitive." url={`/api/factures/${f.id}/annuler`} method="POST" success="Facture annulée" variant="outline" size="default">
                <Ban aria-hidden />
              </ConfirmButton>
            )}
            {peutPayer && (
              <FormDialog
                title="Enregistrer un paiement"
                trigger={
                  <Button>
                    <CreditCard aria-hidden />
                    Enregistrer un paiement
                  </Button>
                }
              >
                <PaiementForm factureId={f.id} reste={reste} />
              </FormDialog>
            )}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Lignes</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Désignation</TableHead>
                  <TableHead>Réf.</TableHead>
                  <TableHead className="text-right">Qté</TableHead>
                  <TableHead className="text-right">PU HT</TableHead>
                  <TableHead className="text-right">TVA</TableHead>
                  <TableHead className="text-right">Total HT</TableHead>
                  {marges && <TableHead className="text-right">Marge</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {groupesSections(f.lignes).map((g, gi) => (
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
                      {refPiece(l) ? sansReference(l.designation, refPiece(l)!) : l.designation}
                      {l.description && <div className="whitespace-pre-line text-xs text-muted-foreground">{l.description}</div>}
                      {l.prixCatalogueHT !== null && tauxRemiseLigne({ prixUnitaireHT: Number(l.prixUnitaireHT), prixCatalogueHT: Number(l.prixCatalogueHT) }) > 0 && (
                        <div className="text-xs text-success">
                          Catalogue {eur(l.prixCatalogueHT.toString())} · remise pro {tauxRemiseLigne({ prixUnitaireHT: Number(l.prixUnitaireHT), prixCatalogueHT: Number(l.prixCatalogueHT) })} %
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="align-top">
                      <RefsLecture reference={l.type === "PIECE" ? refPiece(l) : null} pieces={lireComposition(l.composition)} quantiteLigne={Number(l.quantite)} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{Number(l.quantite)}</TableCell>
                    <TableCell className="text-right tabular-nums">{eur(l.prixUnitaireHT.toString())}</TableCell>
                    <TableCell className="text-right tabular-nums">{Number(l.tvaRate)} %</TableCell>
                    <TableCell className="text-right tabular-nums">{eur(l.totalHT.toString())}</TableCell>
                    {marges && <TableCell className="text-right tabular-nums text-muted-foreground">{l.prixAchatHT ? eur(round2(Number(l.totalHT) - Number(l.prixAchatHT) * Number(l.quantite))) : "–"}</TableCell>}
                  </TableRow>
                ))}
                  {g.titre && (
                    <TableRow className="border-b-2 border-foreground hover:bg-transparent">
                      <TableCell colSpan={5} className="text-right font-semibold">
                        Total {g.titre}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{eur(round2(g.lignes.reduce((n, l) => n + Number(l.totalHT), 0)))}</TableCell>
                      {marges && <TableCell />}
                    </TableRow>
                  )}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
            <div className="ml-auto mt-4 w-72 space-y-1.5 text-sm">
              {Number(f.remisePro) > 0 && (
                <p className="text-xs text-success">
                  Remise professionnelle de {Number(f.remisePro)} % déduite sur les pièces ({eur(montantRemise(f.lignes.map((l) => ({ quantite: Number(l.quantite), prixUnitaireHT: Number(l.prixUnitaireHT), prixCatalogueHT: l.prixCatalogueHT !== null ? Number(l.prixCatalogueHT) : null }))))} HT).
                </p>
              )}
              {f.totalHTAvantRemise !== null && Number(f.remiseGlobaleMontant) > 0 && (
                <>
                  <div className="flex justify-between"><span className="text-muted-foreground">Total HT avant remise</span><span className="tabular-nums">{eur(f.totalHTAvantRemise.toString())}</span></div>
                  <div className="flex justify-between text-success">
                    <span>
                      Remise {f.remiseGlobaleType === "POURCENT" ? `${Number(f.remiseGlobaleValeur)} %` : "commerciale"} (sur {f.remiseGlobaleBase})
                    </span>
                    <span className="tabular-nums">− {eur(f.remiseGlobaleMontant.toString())}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between"><span className="text-muted-foreground">Total HT</span><span className="tabular-nums">{eur(f.totalHT.toString())}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">TVA</span><span className="tabular-nums">{eur(f.totalTVA.toString())}</span></div>
              <div className="flex justify-between border-t pt-2 text-lg font-semibold"><span>Total TTC</span><span className="tabular-nums">{eur(f.totalTTC.toString())}</span></div>
            </div>
          </CardContent>
        </Card>
        <div className="space-y-4">
          {avoirs.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Avoirs</CardTitle>
              </CardHeader>
              <CardContent className="divide-y text-sm">
                {avoirs.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 py-2">
                    <span>
                      <b>{a.numero}</b> · <b className="tabular-nums">−{eur(a.totalTTC.toString())}</b>
                      <span className="block text-xs text-muted-foreground">
                        {dateFR(a.dateEmission)} · {a.remboursement === "REMBOURSE" ? "remboursé au client" : `à déduire (utilisé : ${eur(a.montantUtilise.toString())})`}
                      </span>
                    </span>
                    <a href={`/api/avoirs/${a.id}/pdf`} target="_blank" rel="noopener" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                      <FileDown aria-hidden />
                      PDF
                    </a>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle>Suivi du paiement</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Payé</span><b className="tabular-nums">{eur(paye)}</b></div>
              <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Part payée">
                <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
              </div>
              <div className="flex justify-between"><span className="text-muted-foreground">Reste à payer</span><b className={cn("tabular-nums", reste > 0 && f.statut === "IMPAYEE" && "text-destructive")}>{eur(f.statut === "ANNULEE" ? 0 : reste)}</b></div>
              {f.statut === "IMPAYEE" && <p className="text-xs text-destructive">Échéance dépassée depuis le {dateFR(f.dateEcheance)}.</p>}
              {disponibles.length > 0 && <UtiliserAvoir factureId={f.id} avoirs={disponibles} />}
              {f.paiements.length > 0 && (
                <ul className="divide-y border-t pt-1">
                  {f.paiements.map((p) => (
                    <li key={p.id} className="flex justify-between py-2">
                      <span>
                        {p.nombreFois ? `Paiement en ${p.nombreFois} fois` : LABELS.mode[p.mode]}
                        <span className="block text-xs text-muted-foreground">{dateFR(p.datePaiement)}{p.reference ? ` · ${p.reference}` : ""}</span>
                      </span>
                      <b className="tabular-nums">{eur(p.montant.toString())}</b>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Mode de règlement</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <ModePaiementSelect factureId={f.id} valeur={modePrevu} modifiable={can(user, "update", "facture") && f.statut !== "ANNULEE"} />
              {f.modePaiement === "VIREMENT" &&
                (iban ? (
                  <p className="text-xs text-muted-foreground">L&apos;IBAN et le BIC du garage figurent sur le PDF.</p>
                ) : (
                  <p className="text-xs text-destructive">
                    IBAN / BIC non renseignés : {can(user, "update", "parametre") ? <Link href="/mon-garage" className="underline">les saisir dans « Mon Garage »</Link> : "demandez à l'administrateur de les saisir"}.
                  </p>
                ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Facturation électronique</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <StatusBadge tone={f.statutPA?.startsWith("ERREUR") ? "danger" : f.statutPA ? "ok" : "neutral"}>{f.statutPA ?? "Non transmise"}</StatusBadge>
              {can(user, "update", "facture") && (
                <ConfirmButton
                  label={f.statutPA ? "Retransmettre" : "Transmettre"}
                  title={f.statutPA ? "Retransmettre à la Plateforme Agréée ?" : "Transmettre à la Plateforme Agréée ?"}
                  description="La facture est déposée sur la plateforme de facturation électronique et son statut mis à jour. Rien n'est transmis sans cette confirmation."
                  url={`/api/factures/${f.id}/transmettre`}
                  method="POST"
                  success="Facture transmise"
                  variant="outline"
                  size="sm"
                >
                  <Send aria-hidden />
                </ConfirmButton>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
