import { nomClient } from "@/lib/format";

/** Coordonnées du client imprimées sur une facture. */
export interface CoordonneesClient {
  nom: string;
  adresse: string | null;
  email: string | null;
  siret: string | null;
  tvaNumber: string | null;
}

type ClientSource = { type: string; firstName: string | null; lastName: string | null; companyName: string | null; address: string | null; email: string | null; siret: string | null; tvaNumber: string | null };

export const coordonneesClient = (c: ClientSource): CoordonneesClient => ({ nom: nomClient(c), adresse: c.address, email: c.email, siret: c.siret, tvaNumber: c.tvaNumber });

/**
 * Coordonnées d'une facture : celles figées à son émission, sinon (brouillon, ancienne facture) celles actuelles du
 * client. Une facture émise ne change donc plus quand la fiche du client est modifiée.
 */
export function coordonneesFacture(f: { clientFige: unknown; client: ClientSource }): CoordonneesClient {
  const g = f.clientFige as Partial<CoordonneesClient> | null;
  if (g && typeof g === "object" && typeof g.nom === "string") {
    return { nom: g.nom, adresse: g.adresse ?? null, email: g.email ?? null, siret: g.siret ?? null, tvaNumber: g.tvaNumber ?? null };
  }
  return coordonneesClient(f.client);
}
