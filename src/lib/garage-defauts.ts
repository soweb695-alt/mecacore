// Réglages de départ d'un nouveau garage (inscription ou création par le Super Admin) : les mêmes que ceux du
// garage n°1 à son installation. Ni tarifs, ni clients, ni stock. Module pur.

export const CATEGORIES_PIECES_DEFAUT = ["Filtration", "Freinage", "Pneus", "Batterie", "Direction", "Éclairage"];

export const MODELE_FICHE_CONTROLE_DEFAUT = [
  { libelle: "État des pneus", typeStatuts: "OK_ABIME" as const, points: ["Pneu AV/G", "Pneu AV/D", "Pneu AR/G", "Pneu AR/D"] },
  { libelle: "Contrôle des niveaux", typeStatuts: "OK_NC" as const, points: ["Niveau d'huile", "Niveau d'eau", "Niveau de lave-glace", "Plaquettes de freins", "Carburant"] },
  {
    libelle: "Éléments du véhicule",
    typeStatuts: "OK_A_REPARER" as const,
    points: ["Phare avant", "Antibrouillard", "Clignotant", "Feu de stop", "Feu de recul", "Vitre avant", "Vitre arrière", "Rétroviseur D", "Rétroviseur G", "Gyrophare de recul", "Fanion"],
  },
  { libelle: "Papiers / accessoires de bord", typeStatuts: "CASE" as const, points: ["Carte grise", "Assurance", "Contrôle technique", "Cric", "Roue de secours", "Boîte à pharmacie", "KIT (extincteur, triangle, gilet)"] },
];

/** Rappels de rendez-vous (désactivables dans Campagnes ; aucun envoi sans validation). */
export const CAMPAGNES_DEFAUT = [
  { nom: "Rappel rendez-vous J-7", type: "AUTOMATIQUE" as const, template: "rdv_rappel_j7", declencheur: "RDV_J7", joursAvant: 7, canal: "EMAIL" as const },
  { nom: "Rappel rendez-vous J-1", type: "AUTOMATIQUE" as const, template: "rdv_rappel_j1", declencheur: "RDV_J1", joursAvant: 1, canal: "SMS" as const },
];

export const HORAIRES_DEFAUT = {
  lundi: "08:00-12:00 / 14:00-18:00",
  mardi: "08:00-12:00 / 14:00-18:00",
  mercredi: "08:00-12:00 / 14:00-18:00",
  jeudi: "08:00-12:00 / 14:00-18:00",
  vendredi: "08:00-12:00 / 14:00-18:00",
  samedi: "fermé",
  dimanche: "fermé",
};
