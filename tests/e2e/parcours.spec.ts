import { expect, test } from "@playwright/test";
import { E2E } from "./credentials";
import { login, logout } from "./helpers";

test.describe.configure({ mode: "serial" });

test("1. client → véhicule → devis → validation → OR créé et stock décrémenté", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);

  // Client
  await page.goto("/clients");
  await page.getByRole("button", { name: "Nouveau client" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Prénom", { exact: true }).fill("Sophie");
  await dlg.getByLabel("Nom", { exact: true }).fill("Leroy");
  await dlg.getByLabel("Téléphone").fill("06 12 34 56 78");
  await dlg.getByRole("button", { name: "Créer le client" }).click();
  await expect(page.getByText("Client créé")).toBeVisible();
  await page.getByRole("link", { name: "Sophie Leroy" }).first().click();

  // Véhicule
  await page.getByRole("button", { name: "Ajouter" }).click();
  const dv = page.getByRole("dialog");
  await dv.getByLabel("Immatriculation").fill("AB-123-CD");
  await dv.getByLabel("Marque").fill("Peugeot");
  await dv.getByLabel("Modèle").fill("308");
  await dv.getByRole("button", { name: "Ajouter le véhicule" }).click();
  await expect(page.getByText("AB-123-CD")).toBeVisible();

  // Devis
  await page.getByRole("link", { name: "Nouveau devis" }).click();
  await page.getByLabel("Véhicule sélectionné").selectOption({ index: 1 });
  await page.getByLabel("Kilométrage").fill("84200");
  await page.locator('select[aria-label="Ajouter : Main d\'œuvre"]').selectOption({ index: 1 });
  await page.getByLabel("Ajouter une pièce du stock").fill("E2E");
  await page.getByRole("option", { name: /E2E-PLAQ/ }).click();
  await page.getByLabel("Quantité").nth(1).fill("3");
  await expect(page.getByText("Total TTC").first()).toBeVisible();
  await page.getByRole("button", { name: "Enregistrer en brouillon" }).click();
  await expect(page).toHaveURL(/\/devis\/[a-z0-9]+$/);

  // Le devis est créé en « Brouillon » ; il ne passe à « Envoyé » qu'après un envoi d'e-mail réussi.
  await expect(page.getByText("Brouillon", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Envoyer par e-mail" })).toBeVisible();
  await page.getByRole("button", { name: "Valider le devis" }).click();
  const val = page.getByRole("dialog");
  await val.getByLabel("Technicien").selectOption({ label: "Youssef Amrani" });
  await val.getByLabel("Début").fill("09:00");
  await val.getByLabel("Fin").fill("10:00");
  await val.getByRole("button", { name: "Confirmer la validation" }).click();
  await expect(page.getByText(/OR-\d{4}-0001 créé/)).toBeVisible();

  // Le rendez-vous est sur le planning du technicien
  await page.goto("/rendez-vous");
  await expect(page.getByRole("button", { name: /09:00.*Sophie Leroy/ })).toBeVisible();

  // OR créé
  await page.goto("/ordres-reparation");
  await expect(page.getByRole("link", { name: /OR-\d{4}-0001/ })).toBeVisible();
  await expect(page.getByText("En attente de signature")).toBeVisible();

  // Stock décrémenté : 5 - 3 = 2 (= seuil d'alerte → alerte visuelle)
  await page.goto("/stock");
  await expect(page.getByText("2 / seuil 2")).toBeVisible();
});

test("2. facture depuis le devis → paiement → statut Payée", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/devis?onglet=tous");
  await page.getByRole("link", { name: /DEV-\d{4}-0001/ }).click();
  await page.getByRole("button", { name: "Créer la facture" }).click();
  await page.getByRole("button", { name: "Émettre la facture" }).click();
  await expect(page).toHaveURL(/\/factures\/[a-z0-9]+$/);
  await expect(page.getByText("Émise", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Enregistrer un paiement" }).click();
  await page.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await expect(page.getByText("Paiement enregistré")).toBeVisible();
  await expect(page.getByText("Payée", { exact: true }).first()).toBeVisible();
});

test("3. rendez-vous : un créneau en conflit est refusé", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  const creer = async () => {
    await page.goto("/rendez-vous");
    await page.getByRole("button", { name: "Nouveau RDV" }).click();
    const d = page.getByRole("dialog");
    await d.getByLabel("Rechercher un client").fill("Leroy");
    await d.getByRole("option", { name: "Sophie Leroy", exact: true }).click();
    await d.getByLabel("Véhicule").selectOption({ index: 1 });
    await d.getByRole("combobox", { name: "Collaborateur" }).click();
    await d.getByRole("option", { name: "Youssef Amrani" }).click();
    await d.getByLabel("Début").fill("14:00");
    await d.getByLabel("Fin").fill("15:00");
    await d.getByRole("button", { name: "Créer le rendez-vous" }).click();
  };
  await creer();
  await expect(page.getByText("Rendez-vous créé")).toBeVisible();
  await creer();
  await expect(page.getByRole("alert").filter({ hasText: "déjà un rendez-vous" })).toBeVisible();
});

test("4. le mécanicien n'accède ni aux marges ni aux prix d'achat", async ({ page, request }) => {
  const fond = () => page.evaluate(() => getComputedStyle(document.querySelector("aside")!).backgroundColor);

  // L'admin voit marge et prix d'achat. Même barre latérale pour tous les rôles ; le rôle est affiché en texte.
  await login(page, E2E.admin.email, E2E.admin.password);
  await expect(page.getByText("Administrateur", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Campagnes" })).toBeVisible();
  expect(await fond()).toBe("rgb(255, 255, 255)");
  await page.goto("/stock");
  await expect(page.getByRole("columnheader", { name: "Prix achat HT" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Marge €" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Marge %" })).toBeVisible();
  await logout(page);

  // Le magasin (rôle SECRETARIAT) : prix d'achat visible mais pas la marge.
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  expect(await fond()).toBe("rgb(255, 255, 255)");
  await expect(page.getByText("Magasin", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Campagnes" })).toBeVisible();
  await page.goto("/stock");
  await expect(page.getByRole("columnheader", { name: "Prix vente HT" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Prix achat HT" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Marge" })).toHaveCount(0);
  const stockSec = await page.evaluate(async () => (await fetch("/api/stock")).text());
  expect(stockSec).toMatch(/prixAchatHT/);
  expect(stockSec).not.toMatch(/margePct/);
  await logout(page);

  // L'atelier (rôle MECANICIEN) : navigation réduite, pages et API interdites.
  await login(page, E2E.mecanicien.email, E2E.mecanicien.password);
  expect(await fond()).toBe("rgb(255, 255, 255)");
  await expect(page.getByText("Atelier", { exact: true }).first()).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  await expect(nav.getByRole("link")).toHaveCount(3); // Planning, Ordres de réparation, Sortie de pièces
  // Planning d'abord : c'est la page d'accueil de l'atelier (vue Jour), puis les ordres de réparation.
  await expect(page).toHaveURL(/\/rendez-vous$/);
  await expect(page.getByRole("heading", { name: "Mon planning" })).toBeVisible();
  await expect(nav.getByRole("link").first()).toHaveText(/Rendez-vous/);
  await expect(nav.getByRole("link", { name: "Campagnes" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Ordres de réparation" })).toBeVisible();
  for (const chemin of ["/stock", "/factures", "/analyse", "/collaborateurs", "/devis", "/tarifs", "/campagnes", "/parametres", "/factures/nouvelle"]) {
    await page.goto(chemin);
    await expect(page).toHaveURL(/\/rendez-vous/);
  }
  const statuts = await page.evaluate(async () => {
    const r: Record<string, number> = {};
    for (const u of ["/api/stock", "/api/tarifs", "/api/devis/x/pdf", "/api/factures/x/pdf", "/api/analyse/export?type=factures"]) r[u] = (await fetch(u)).status;
    r["POST /api/collaborateurs"] = (await fetch("/api/collaborateurs", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status;
    r["POST /api/factures/manuelle"] = (await fetch("/api/factures/manuelle", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status;
    r["POST /api/points-controle"] = (await fetch("/api/points-controle", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status;
    r["POST /api/devis"] = (await fetch("/api/devis", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status;
    return r;
  });
  for (const [url, status] of Object.entries(statuts)) expect(status, url).toBe(403);

  // Sans session : 401 sur l'API, redirection sur les pages.
  const anon = await request.get("/api/stock");
  expect(anon.status()).toBe(401);
});

test("5. devis de pièces → bon de livraison en attente ; seuil d'alerte → bon de commande automatique", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/devis/nouveau");
  await page.getByLabel("Type de devis").selectOption("PIECE");
  // Le client se retrouve par la plaque du véhicule.
  await page.getByLabel("Rechercher un véhicule par plaque, VIN ou client").fill("AB-123");
  await page.getByRole("option", { name: /AB-123-CD/ }).click();
  await expect(page.getByText("Sophie Leroy").first()).toBeVisible();
  await page.getByLabel("Ajouter une pièce du stock").fill("E2E");
  await page.getByRole("option", { name: /E2E-PLAQ/ }).click();
  await page.getByRole("button", { name: "Enregistrer en brouillon" }).click();
  await expect(page).toHaveURL(/\/devis\/[a-z0-9]+$/);
  await page.getByRole("button", { name: "Valider le devis" }).click();
  await page.getByRole("button", { name: "Confirmer la validation" }).click();
  await expect(page.getByText(/BL-\d{4}-0001 en attente de livraison/)).toBeVisible();

  // Pièces & Livraisons : la pièce passée sous le seuil est à commander (une ligne par pièce, « Automatique »).
  await page.goto("/pieces-livraisons?onglet=commander");
  await expect(page.getByText("Automatique").first()).toBeVisible();
  await page.goto("/pieces-livraisons?onglet=livraisons");
  await expect(page.getByRole("cell", { name: /^BL-\d{4}-0001/ })).toBeVisible();
  await expect(page.getByText("En attente", { exact: true }).first()).toBeVisible();
  // Liste compacte sur ordinateur : les actions d'un bon sont dans son menu « ⋯ ».
  await page.getByRole("button", { name: /^Actions BL-\d{4}-0001/ }).click();
  await page.getByRole("menuitem", { name: "Prêt à être retiré" }).click();
  await expect(page.getByText("Commande prête à être retirée")).toBeVisible();
  await page.getByRole("button", { name: /^Actions BL-\d{4}-0001/ }).click();
  await page.getByRole("menuitem", { name: "Marquer livré" }).click();
  await expect(page.getByText("Commande livrée")).toBeVisible();
  await page.getByRole("button", { name: /^Actions BL-\d{4}-0001/ }).click();
  await expect(page.getByRole("menuitem", { name: "Envoyer le BL" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Tablette : cartes empilées, sans défilement horizontal.
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(page.getByRole("list", { name: "Bons de livraison" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Envoyer le BL" }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("6. la fiche d'un véhicule liste ses devis et factures", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/vehicules");
  await page.getByRole("link", { name: "AB-123-CD" }).first().click();
  await expect(page.getByRole("heading", { name: /AB-123-CD/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /DEV-\d{4}-0001/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /FAC-\d{4}-0001/ })).toBeVisible();
  await expect(page.getByText("84 200 km").first()).toBeVisible();
});

test("7. facturation groupée : bons livrés cochés → une seule facture", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/pieces-livraisons?onglet=livraisons");
  const ligne = page.getByRole("row", { name: /BL-\d{4}-0001/ });
  await expect(ligne.getByText("Livré", { exact: true })).toBeVisible();
  await page.getByLabel(/Sélectionner BL-\d{4}-0001/).check();
  await page.getByRole("button", { name: "Transformer en facture" }).click();
  await page.getByRole("button", { name: "Émettre la facture" }).click();
  await expect(page).toHaveURL(/\/factures\/[a-z0-9]+$/);
  await expect(page.getByText(/regroupe BL-\d{4}-0001/)).toBeVisible();
});

test("8. client créé à la volée depuis le devis, puis sélectionné automatiquement", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/devis/nouveau");
  await page.getByRole("button", { name: "Nouveau client" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Nom", { exact: true }).fill("Dupont");
  await d.getByLabel("Prénom", { exact: true }).fill("Marie");
  await d.getByRole("button", { name: "Créer le client" }).click();
  await expect(page.getByText("Client créé")).toBeVisible();
  await expect(page.getByText("Marie Dupont").first()).toBeVisible();
});

test("9. import de pièces : aperçu, puis import des lignes valides ; export disponible", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/stock");
  await expect(page.getByRole("link", { name: /Exporter \(Excel\)/ })).toBeVisible();
  await page.getByRole("button", { name: "Importer", exact: true }).click();
  const d = page.getByRole("dialog");
  await expect(d.getByText("Format attendu")).toBeVisible();
  const fichier = "Référence;Désignation;Prix vente HT;Stock;Seuil d'alerte\nE2E-IMPORT;Pièce importée;19,90;12;3\nE2E-PLAQ;;;4;\nKO;;5;1;\n";
  await d.getByLabel("Choisir un fichier à importer").setInputFiles({ name: "pieces.csv", mimeType: "text/csv", buffer: Buffer.from(fichier, "utf-8") });
  await d.getByRole("button", { name: "Analyser le fichier" }).click();
  await expect(d.getByText("1 à créer")).toBeVisible();
  await expect(d.getByText("1 à mettre à jour")).toBeVisible();
  await expect(d.getByText("1 en erreur")).toBeVisible();
  await expect(d.getByText(/Nouvelle pièce : désignation obligatoire/)).toBeVisible();
  await d.getByRole("button", { name: /Importer 2 lignes valides/ }).click();
  await expect(page.getByText(/1 pièce créée, 1 mise à jour, 1 ligne en erreur/)).toBeVisible();
  await d.getByRole("button", { name: "Fermer" }).click();
  await page.goto("/stock?q=E2E-IMPORT");
  await expect(page.getByRole("cell", { name: "E2E-IMPORT" })).toBeVisible();
});

test("10. client PRO : réduction automatique sur les pièces seulement (pas sur la main d'œuvre)", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/clients");
  await page.getByRole("button", { name: "Nouveau client" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Type de client").selectOption("PRO");
  await d.getByLabel("Raison sociale").fill("Garage Pro E2E");
  await d.getByLabel("Réduction sur les pièces (%)").fill("10");
  await d.getByLabel("Nom du contact", { exact: true }).fill("Pro");
  await d.getByRole("button", { name: "Créer le client" }).click();
  await expect(page.getByText("Client créé")).toBeVisible();

  await page.goto("/devis/nouveau");
  await page.getByLabel("Type de devis").selectOption("PIECE");
  await page.getByLabel("Rechercher un client", { exact: true }).fill("Garage Pro");
  await page.getByRole("option", { name: "Garage Pro E2E" }).click();
  await page.getByLabel("Ajouter une pièce du stock").fill("E2E-IMPORT");
  await page.getByRole("option", { name: /E2E-IMPORT/ }).click();
  // Prix affichés en TTC : 19,90 HT − 10 % = 17,91 HT, soit 21,49 TTC (catalogue 23,88 TTC).
  await expect(page.getByLabel("Prix unitaire TTC")).toHaveValue("21.49");
  await expect(page.getByText(/17,91.*HT/).first()).toBeVisible();
  await expect(page.getByText(/Catalogue .*23,88.* TTC · remise 10 %/)).toBeVisible();
  await page.locator('select[aria-label="Ajouter : Forfait"]').selectOption("__libre");
  await expect(page.getByLabel("Prix unitaire TTC").nth(1)).toHaveValue("0");
});

test("11. onglet Campagnes : le Magasin prépare une campagne e-mail", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.getByRole("link", { name: "Campagnes" }).click();
  await expect(page).toHaveURL(/\/campagnes$/);
  await page.getByRole("button", { name: "Nouvelle campagne" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Nom de la campagne (usage interne)").fill("Pneus hiver");
  await d.getByLabel("Objet de l'e-mail").fill("-15 % sur les pneus d'hiver");
  await d.getByLabel("Message").fill("Bonjour {prenom},\n\nProfitez de -15 % sur les pneus d'hiver jusqu'au 30 novembre.");
  await d.getByRole("button", { name: "Créer la campagne" }).click();
  await expect(page.getByText("Campagne créée")).toBeVisible();
  await expect(page.getByRole("row", { name: /Pneus hiver/ }).getByText("Brouillon")).toBeVisible();
  await expect(page.getByText(/pas encore configuré \(Gmail ou Brevo, voir Mon Garage\)/)).toBeVisible();
});

test("12. OR : travaux, fiche de contrôle et kilométrage par l'atelier, puis facture brouillon émise par le Magasin", async ({ page }) => {
  // Le Magasin crée et valide un devis mécanique : nouvel OR pour Youssef.
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/clients");
  await page.getByRole("link", { name: "Sophie Leroy" }).first().click();
  await page.getByRole("link", { name: "Nouveau devis" }).click();
  await page.getByLabel("Véhicule sélectionné").selectOption({ index: 1 });
  await page.getByLabel("Kilométrage").fill("84200");
  await page.locator('select[aria-label="Ajouter : Main d\'œuvre"]').selectOption({ index: 1 });
  // Pièce placée sous la main d'œuvre : l'atelier la voit avec cette prestation.
  await page.getByLabel("Ajouter une pièce du stock").fill("E2E");
  await page.getByRole("option", { name: /E2E-PLAQ/ }).click();
  await page.getByRole("button", { name: "Enregistrer en brouillon" }).click();
  await expect(page).toHaveURL(/\/devis\/[a-z0-9]+$/);
  await page.getByRole("button", { name: "Valider le devis" }).click();
  const val = page.getByRole("dialog");
  await val.getByLabel("Technicien").selectOption({ label: "Youssef Amrani" });
  await val.getByLabel("Début").fill("16:00");
  await val.getByLabel("Fin").fill("17:00");
  await val.getByRole("button", { name: "Confirmer la validation" }).click();
  const cree = page.getByText(/OR-\d{4}-\d{4} créé/);
  await expect(cree).toBeVisible();
  const numeroOr = (await cree.textContent())!.match(/OR-\d{4}-\d{4}/)![0];
  await logout(page);

  // L'atelier : signature du client, démarrage, fiche de contrôle, fin des travaux avec le kilométrage.
  await login(page, E2E.mecanicien.email, E2E.mecanicien.password);
  await page.getByRole("link", { name: "Rendez-vous" }).click();
  await expect(page.getByRole("heading", { name: "Mon planning" })).toBeVisible();
  await page.goto("/ordres-reparation");
  await page.getByRole("link", { name: new RegExp(numeroOr) }).click();
  await expect(page).toHaveURL(/\/ordres-reparation\/[a-z0-9]+$/);
  const signe = await page.evaluate(async () => {
    const id = location.pathname.split("/").pop();
    const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    return (await fetch(`/api/ordres-reparation/${id}/signature`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image }) })).status;
  });
  expect(signe).toBe(200);
  // PDF de l'OR : l'atelier n'a que la version sans prix.
  await page.reload();
  await expect(page.getByRole("link", { name: "PDF de l'OR" })).toBeVisible();
  await expect(page.getByRole("link", { name: "PDF avec prix" })).toHaveCount(0);
  const pdfOr = await page.evaluate(async () => {
    const r = await fetch(`/api/ordres-reparation/${location.pathname.split("/").pop()}/pdf?prix=1`);
    return { status: r.status, type: r.headers.get("content-type") };
  });
  expect(pdfOr).toEqual({ status: 200, type: "application/pdf" });
  await page.reload();
  // Plus de chronomètre ni de bouton « Démarrer » : les travaux et leurs pièces sont listés directement.
  await expect(page.getByRole("button", { name: "Démarrer les travaux" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Travaux et pièces" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Pièces" }).getByText("E2E-PLAQ")).toBeVisible();
  // Photo : enregistrée en base (aucun stockage de fichiers requis) puis affichée.
  await page.getByLabel("Ajouter une photo").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
  await expect(page.getByText("Photo ajoutée")).toBeVisible();
  await expect(page.getByAltText("Photo de l'ordre de réparation")).toBeVisible();
  const srcPhoto = await page.getByAltText("Photo de l'ordre de réparation").getAttribute("src");
  expect(await page.evaluate(async (u) => { const r = await fetch(u!); return `${r.status} ${r.headers.get("content-type")}`; }, srcPhoto)).toBe("200 image/jpeg");
  await expect(page.getByRole("button", { name: "Terminer l'ordre" })).toBeDisabled();
  await expect(page.getByText("Validez d'abord la fiche de contrôle ci-dessous.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Valider et transmettre au Magasin" })).toBeDisabled();
  // Fiche par catégories : « Ok » partout, un pneu abîmé, le fanion non concerné, les papiers cochés sauf le cric.
  const ok = page.getByRole("radio", { name: /: Ok$/ });
  const n = await ok.count();
  expect(n).toBe(20);
  for (let i = 0; i < n; i++) await ok.nth(i).click();
  await page.getByRole("radio", { name: "Pneu AV/G : Abîmé" }).click();
  await page.getByRole("radio", { name: "Fanion : non concerné" }).click();
  const papiers = page.getByRole("checkbox", { name: /: Ok$/ });
  for (let i = 0; i < (await papiers.count()); i++) if (!(await papiers.nth(i).getAttribute("aria-label"))!.startsWith("Cric")) await papiers.nth(i).click();
  // Croquis : une croix sur l'avant droit.
  const croquis = page.getByRole("button", { name: /Schéma du véhicule/ });
  await croquis.scrollIntoViewIfNeeded();
  const boite = (await croquis.boundingBox())!;
  await page.mouse.click(boite.x + boite.width * 0.85, boite.y + boite.height * 0.25);
  await expect(croquis).toHaveAttribute("aria-label", /1 dommage signalé/);
  await page.getByLabel("Observations").fill("Pneu avant gauche abîmé");
  // Examinant : nom et prénom pré-remplis, signature au doigt.
  await expect(page.getByLabel("Nom de l'examinant", { exact: true })).toHaveValue("Amrani");
  await page.getByLabel("Signature de l'examinant").scrollIntoViewIfNeeded();
  const zone = (await page.getByLabel("Signature de l'examinant").boundingBox())!;
  await page.mouse.move(zone.x + 20, zone.y + 30);
  await page.mouse.down();
  await page.mouse.move(zone.x + 120, zone.y + 60, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Enregistrer la signature" }).click();
  await page.getByRole("button", { name: "Valider et transmettre au Magasin" }).click();
  await expect(page.getByText("Fiche transmise au Magasin")).toBeVisible();
  await expect(page.getByAltText("Signature de l'examinant")).toBeVisible();
  await page.getByRole("button", { name: "Terminer l'ordre" }).click();
  const fin = page.getByRole("dialog");
  await expect(fin.getByLabel("Kilométrage au compteur")).toHaveValue("84200");
  await fin.getByLabel("Kilométrage au compteur").fill("84350");
  await fin.getByRole("button", { name: "Terminer et transmettre" }).click();
  await expect(page.getByText("Ordre terminé et transmis au Magasin")).toBeVisible();
  await expect(page.getByText("À traiter par le Magasin").first()).toBeVisible();
  await logout(page);

  // Le Magasin : alerte, pastille, onglet dédié ; il finalise puis émet la facture préparée.
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await expect(page.getByText(`${numeroOr} à traiter par le Magasin`)).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navigation principale" }).getByLabel("1 ordre de réparation à traiter")).toBeVisible();
  await page.goto("/ordres-reparation?vue=magasin");
  await expect(page.getByRole("link", { name: numeroOr })).toBeVisible();
  await expect(page.getByText("84 350 km")).toBeVisible();
  // Vérification du responsable : signature du Magasin, puis impression de la fiche.
  await page.getByRole("link", { name: numeroOr }).click();
  await expect(page.getByRole("link", { name: "PDF avec prix" })).toBeVisible();
  await expect(page.getByRole("link", { name: "PDF sans prix" })).toBeVisible();
  await page.getByLabel("Signature du responsable").scrollIntoViewIfNeeded();
  const zoneResp = (await page.getByLabel("Signature du responsable").boundingBox())!;
  await page.mouse.move(zoneResp.x + 20, zoneResp.y + 30);
  await page.mouse.down();
  await page.mouse.move(zoneResp.x + 140, zoneResp.y + 50, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Enregistrer la signature" }).click();
  await page.getByRole("button", { name: "Signer la vérification" }).click();
  await expect(page.getByText("Fiche vérifiée et signée")).toBeVisible();
  const fiche = await page.evaluate(async () => {
    const r = await fetch(`${location.pathname}`.replace("/ordres-reparation/", "/api/ordres-reparation/") + "/fiche/pdf");
    return { status: r.status, type: r.headers.get("content-type") };
  });
  expect(fiche).toEqual({ status: 200, type: "application/pdf" });
  await expect(page.getByRole("link", { name: "Imprimer la fiche", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Imprimer la fiche de contrôle" })).toHaveAttribute("href", /\/fiche\/pdf$/);
  await page.goto("/ordres-reparation?vue=magasin");
  await page.getByRole("link", { name: "Finaliser la facture" }).click();
  await expect(page.getByRole("heading", { name: /Facture à émettre/ })).toBeVisible();
  await expect(page.getByText("Brouillon", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Émettre la facture" }).click();
  await expect(page.getByText(/Facture FAC-\d{4}-\d{4} émise/)).toBeVisible();
  await expect(page.getByText("Émise", { exact: true })).toBeVisible();
  await page.goto("/ordres-reparation?vue=magasin");
  await expect(page.getByText("Aucun ordre de réparation à traiter.")).toBeVisible();
});

test("13. administrateur : Mon Garage (coordonnées, IBAN / BIC), points de contrôle ; facture manuelle avec remise globale et virement", async ({ page }) => {
  await login(page, E2E.admin.email, E2E.admin.password);
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Coordonnées et horaires" }).click();
  await page.getByLabel("Téléphone").fill("04 78 00 00 00");
  await page.getByRole("button", { name: "Enregistrer" }).first().click();
  await expect(page.getByText("Informations du garage enregistrées")).toBeVisible();
  await page.getByLabel("IBAN").fill("FR14 2004 1010 0505 0001 3M02 606");
  await page.getByLabel("BIC").fill("PSSTFRPP");
  await page.getByRole("button", { name: "Enregistrer" }).last().click();
  await expect(page.getByText("Coordonnées bancaires enregistrées")).toBeVisible();
  // Sans variables Brevo : état « non configuré » explicite et test d'envoi désactivé.
  await expect(page.getByText(/Non configuré : BREVO_API_KEY et BREVO_SENDER_EMAIL manquent/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Envoyer le test" })).toBeDisabled();
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Paramètres" }).click();
  await page.getByRole("link", { name: "Fiche de contrôle" }).click();
  await page.getByLabel("Nouveau point de contrôle").nth(2).fill("Géométrie");
  await page.getByRole("button", { name: "Ajouter", exact: true }).nth(2).click();
  await expect(page.getByText("Point ajouté")).toBeVisible();
  await expect.poll(async () => page.getByLabel(/Libellé du point/).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toContain("Géométrie");
  await page.getByLabel("Nouvelle catégorie de contrôle").fill("Carrosserie");
  await page.getByLabel("Statuts de la nouvelle catégorie").selectOption("OK_ABIME");
  await page.getByRole("button", { name: "Ajouter la catégorie" }).click();
  await expect(page.getByText("Catégorie ajoutée")).toBeVisible();

  // Facture manuelle : client, ligne libre, remise de 10 % sur le HT, règlement par virement.
  await page.goto("/factures");
  await page.getByRole("link", { name: "Nouvelle facture" }).click();
  await page.getByLabel("Rechercher un client", { exact: true }).fill("Sophie");
  await page.getByRole("option", { name: /Sophie Leroy/ }).click();
  // Main d'œuvre : un tarif existe, la liste propose aussi une ligne libre.
  await page.locator('select[aria-label="Ajouter : Main d\'œuvre"]').selectOption("__libre");
  await page.getByLabel("Désignation").fill("Diagnostic électronique");
  await page.getByLabel("PU HT (€)").fill("100");
  await page.getByLabel("Remise globale").fill("10");
  await page.getByLabel("Mode de règlement prévu").selectOption("VIREMENT");
  await expect(page.getByText("120,00").first()).not.toBeVisible();
  await expect(page.getByText(/108,00/).first()).toBeVisible(); // 100 − 10 % = 90 HT → 108 € TTC
  // Brouillon d'abord : sans numéro, modifiable ; aperçu PDF filigrané ; puis émission.
  await page.getByRole("button", { name: "Enregistrer en brouillon" }).click();
  await expect(page).toHaveURL(/\/factures\/[a-z0-9]+$/);
  await expect(page.getByRole("heading", { name: /Facture à émettre/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Supprimer le brouillon" })).toBeVisible();
  // Le PDF est vérifié par la réponse du serveur : selon le navigateur, il s'affiche ou se télécharge (Chromium sans interface).
  const [apercu, pdfApercu] = await Promise.all([
    page.waitForEvent("popup"),
    page.context().waitForEvent("response", (r) => /\/api\/factures\/[a-z0-9]+\/pdf$/.test(r.url())),
    page.getByRole("button", { name: "Aperçu PDF" }).click(),
  ]);
  expect(pdfApercu.status()).toBe(200);
  expect(pdfApercu.headers()["content-type"]).toBe("application/pdf");
  await apercu.close();
  await page.getByRole("button", { name: "Émettre la facture" }).click();
  await expect(page.getByText("saisie manuelle")).toBeVisible();
  await expect(page.getByText(/Remise 10 % \(sur HT\)/)).toBeVisible();
  await expect(page.getByText("L'IBAN et le BIC du garage figurent sur le PDF.")).toBeVisible();
  const pdf = await page.evaluate(async () => {
    const id = location.pathname.split("/").pop();
    const r = await fetch(`/api/factures/${id}/pdf`);
    return { status: r.status, type: r.headers.get("content-type") };
  });
  expect(pdf).toEqual({ status: 200, type: "application/pdf" });
});

test("14. factures : export de la sélection (Excel et PDF groupé) ; onglet Relances", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/factures");
  await expect(page.getByRole("button", { name: "Exporter la sélection (Excel)" })).toBeDisabled();
  await page.getByRole("checkbox", { name: "Tout sélectionner sur cette page" }).check();
  await expect(page.getByText(/\d+ factures? sélectionnées?/)).toBeVisible();
  const [xlsx] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Exporter la sélection (Excel)" }).click()]);
  expect(xlsx.suggestedFilename()).toMatch(/^factures-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PDF groupé" }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);

  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Relances" }).click();
  await expect(page.getByRole("heading", { name: "Relances" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Nombre de relances" })).toBeVisible();
});

test("15. devis : nouvelle pièce créée à la volée, prix TTC, brouillon ; puis un retour consigné rattaché au client", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/devis/nouveau");
  await page.getByLabel("Type de devis").selectOption("PIECE");
  await page.getByLabel("Rechercher un client", { exact: true }).fill("Sophie");
  await page.getByRole("option", { name: /Sophie Leroy/ }).first().click();

  await page.getByRole("button", { name: "Nouvelle pièce" }).click();
  const d = page.getByRole("dialog");
  // Même formulaire que le Stock : case d'alerte présente et cochée par défaut, prix HT et TTC synchronisés.
  await expect(d.getByLabel("Alerter quand le stock atteint le seuil")).toBeChecked();
  await d.getByLabel("Référence", { exact: true }).fill("E2E-RAPIDE");
  await d.getByLabel("Désignation").fill("Ampoule H7");
  await d.getByLabel("Prix achat HT (€)").fill("3");
  await d.getByLabel("Prix vente HT (€)").fill("10");
  await expect(d.getByLabel("Prix vente TTC (€)")).toHaveValue("12");
  await d.getByLabel("Stock", { exact: true }).fill("1");
  await d.getByRole("button", { name: "Créer et ajouter au devis" }).click();
  await expect(page.getByLabel("Prix unitaire TTC")).toHaveValue("12");

  // Stock insuffisant : alerte visible, mais l'enregistrement n'est pas bloqué.
  await page.getByLabel("Quantité").fill("3");
  await expect(page.getByText(/il manquera 2 pièces/)).toBeVisible();
  await page.getByRole("button", { name: "Enregistrer en brouillon" }).click();
  await expect(page).toHaveURL(/\/devis\/[a-z0-9]+$/);
  await expect(page.getByText("Brouillon", { exact: true }).first()).toBeVisible();

  // Retour consigné rattaché au client.
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Pièces & Livraisons" }).click();
  await page.getByRole("navigation", { name: "Pièces et livraisons" }).getByRole("link", { name: /Retours et consignes/ }).click();
  await page.getByRole("button", { name: "Nouveau retour" }).click();
  const r = page.getByRole("dialog");
  await r.getByLabel("Type").selectOption("CONSIGNE");
  await r.getByLabel("Désignation").fill("Étrier échange standard");
  await r.getByLabel("Montant de la consigne HT (€)").fill("45");
  await r.getByLabel("Rechercher un client").fill("Sophie");
  await page.getByRole("option", { name: /Sophie Leroy/ }).first().click();
  await r.getByRole("button", { name: "Créer" }).click();
  await expect(page.getByText(/RET-\d{4}-0001 enregistré/)).toBeVisible();
  await expect(page.getByRole("row", { name: /Étrier échange standard/ })).toContainText("Sophie Leroy");
  await expect(page.getByText("45,00 €").first()).toBeVisible();
});

test("16. devis : PU HT et PU TTC se mettent à jour l'un l'autre ; 2 × 17,50 € TTC = 35,00 € (et non 34,99 €)", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/devis/nouveau");
  await page.getByLabel("Type de devis").selectOption("PIECE");
  await page.getByLabel("Rechercher un client", { exact: true }).fill("Sophie");
  await page.getByRole("option", { name: /Sophie Leroy/ }).first().click();
  await page.getByLabel("Ajouter : Frais divers").selectOption("__libre");
  await page.getByLabel("Désignation").fill("Contrôle éclairage");

  // Saisie du HT : le TTC suit immédiatement, ainsi que les totaux.
  await page.getByLabel("Prix unitaire HT").fill("29,17");
  await expect(page.getByLabel("Prix unitaire TTC")).toHaveValue("35");

  // Saisie du TTC : le HT suit ; le total TTC est exactement celui saisi.
  await page.getByLabel("Quantité").fill("2");
  await page.getByLabel("Prix unitaire TTC").fill("17,50");
  await expect(page.getByLabel("Prix unitaire HT")).toHaveValue("14.58");
  const totalTTC = page.locator("div", { hasText: /^Total TTC/ }).last();
  await expect(totalTTC).toContainText("35,00");

  await page.getByRole("button", { name: "Enregistrer en brouillon" }).click();
  await expect(page).toHaveURL(/\/devis\/[a-z0-9]+$/);
  await expect(page.getByLabel("Prix unitaire TTC")).toHaveValue("17.5");
  await expect(page.locator("div", { hasText: /^Total TTC/ }).last()).toContainText("35,00");
});

test("17. listes (Data Table) : tri serveur dans l'URL, tri et recherche dans le navigateur", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/clients");
  await page.getByRole("columnheader", { name: "Client" }).getByRole("button").click();
  await expect(page).toHaveURL(/tri=nom&ordre=(asc|desc)/);
  await expect(page.getByRole("columnheader", { name: "Client" })).toHaveAttribute("aria-sort", /ascending|descending/);

  await page.goto("/vehicules");
  await page.getByRole("columnheader", { name: "Plaque" }).getByRole("button").click();
  await expect(page.getByRole("columnheader", { name: "Plaque" })).toHaveAttribute("aria-sort", /ascending|descending/);
  // Recherche insensible aux accents et à la casse.
  await page.getByLabel("Filtrer ces véhicules…").fill("leroy");
  await expect(page.getByRole("row", { name: /Leroy/ }).first()).toBeVisible();
  await page.getByLabel("Filtrer ces véhicules…").fill("zzzz-aucun");
  await expect(page.getByText("Aucune ligne ne correspond à cette recherche.")).toBeVisible();
});

test("18. administrateur : import de clients depuis un export Pennylane (aperçu puis import)", async ({ page }) => {
  const { CSV_PENNYLANE } = await import("../fixtures/pennylane");
  await login(page, E2E.admin.email, E2E.admin.password);
  await page.goto("/clients");
  await page.getByRole("button", { name: "Importer" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Choisir un fichier à importer").setInputFiles({ name: "clients.csv", mimeType: "text/csv", buffer: Buffer.from(CSV_PENNYLANE, "utf-8") });
  await d.getByRole("button", { name: "Analyser le fichier" }).click();
  await expect(d.getByText("3 à créer")).toBeVisible();
  await expect(d.getByText("Nom ou dénomination manquant.")).toBeVisible();
  await d.getByRole("button", { name: /Importer 3 lignes valides/ }).click();
  await expect(page.getByText(/3 clients créés/)).toBeVisible();
  await page.goto("/clients?q=GARAGE%20DU%20PONT");
  await expect(page.getByRole("link", { name: "GARAGE DU PONT" })).toBeVisible();
});

test("19. stock : prix de vente HT, TTC et marge (€ et %) modifiables et synchronisés ; alerte décochée enregistrée", async ({ page }) => {
  await login(page, E2E.admin.email, E2E.admin.password);
  await page.goto("/stock");
  await page.getByRole("button", { name: /Nouvelle pièce/ }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Référence", { exact: true }).fill("E2E-SYNC");
  await d.getByLabel("Désignation").fill("Disque de frein E2E");
  await d.getByLabel("Prix achat HT (€)").fill("10");

  // TTC saisi → HT et marge recalculés ; 35,00 € TTC reste 35,00 €.
  await d.getByLabel("Prix vente TTC (€)").fill("35");
  await expect(d.getByLabel("Prix vente HT (€)")).toHaveValue("29.17");
  await expect(d.getByLabel("Marge HT (€)")).toHaveValue("19,17");
  // Marge en % (sur le prix d'achat) → HT et TTC recalculés : achat 10 € + 20 % = 12 € HT, 14,40 € TTC.
  await d.getByLabel("Marge (% du prix d'achat)").fill("20");
  await expect(d.getByLabel("Prix vente HT (€)")).toHaveValue("12");
  await expect(d.getByLabel("Prix vente TTC (€)")).toHaveValue("14.4");
  // Marge en € → HT et TTC recalculés.
  await d.getByLabel("Marge HT (€)").fill("5");
  await expect(d.getByLabel("Prix vente HT (€)")).toHaveValue("15");
  await expect(d.getByLabel("Prix vente TTC (€)")).toHaveValue("18");
  await expect(d.getByLabel("Marge (% du prix d'achat)")).toHaveValue("50");
  // Prix d'achat modifié : la marge suit, le prix de vente ne bouge pas.
  await d.getByLabel("Prix achat HT (€)").fill("12");
  await expect(d.getByLabel("Marge HT (€)")).toHaveValue("3");
  await expect(d.getByLabel("Prix vente HT (€)")).toHaveValue("15");

  await d.getByLabel("Alerter quand le stock atteint le seuil").uncheck();
  await d.getByRole("button", { name: "Créer la pièce" }).click();
  await expect(d).toBeHidden();
  await page.getByRole("link", { name: "E2E-SYNC" }).first().click();
  await expect(page.getByText("Vente TTC : 18,00 €")).toBeVisible();
  await expect(page.getByText("Alerte de seuil désactivée")).toBeVisible();
});

test("20. Paramètres : facturation, modèle d'e-mail avec variable, catégories ; Livraisons avant Commandes", async ({ page }) => {
  await login(page, E2E.admin.email, E2E.admin.password);
  await page.goto("/parametres");

  // Facturation : Espèces décoché, délai 15 jours, remise affichée dans le total.
  await page.getByLabel("Espèces").uncheck();
  await page.getByLabel("Délai de paiement").selectOption("15");
  await page.getByLabel("Remise professionnelle").selectOption("TOTAL");
  await expect(page.getByText(/une ligne « Remise PRO » est déduite/)).toBeVisible();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Paramètres de facturation enregistrés")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Espèces")).not.toBeChecked();
  await expect(page.getByLabel("Délai de paiement")).toHaveValue("15");

  // Communication : variable insérée dans l'objet à l'emplacement du curseur.
  await page.getByRole("link", { name: "Communication" }).click();
  const objet = page.locator("#vehiculePret-sujet");
  await objet.fill("Prêt : ");
  await objet.focus();
  await page.getByRole("button", { name: "Nom du client" }).first().click();
  await expect(objet).toHaveValue("Prêt : {{client_nom}}");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Paramètres de communication enregistrés")).toBeVisible();

  // Stocks : nouvelle catégorie, proposée dans la fiche pièce avec le seuil par défaut.
  await page.getByRole("link", { name: "Stocks & alertes" }).click();
  await page.getByLabel("Nouvelle catégorie").fill("Échappement");
  await page.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.getByText("Catégorie ajoutée")).toBeVisible();
  await page.goto("/stock");
  await page.getByRole("button", { name: /Nouvelle pièce/ }).click();
  const d = page.getByRole("dialog");
  // Catégorie proposée au fil de la frappe (sans accent ni majuscule).
  await d.getByLabel("Catégorie").fill("echa");
  await d.getByRole("option", { name: "Échappement" }).click();
  await expect(d.getByLabel("Catégorie")).toHaveValue("Échappement");
  await expect(d.getByLabel("Seuil d'alerte")).toHaveValue("5");
  await page.keyboard.press("Escape");

  // Pièces & Livraisons : onglets dans l'ordre pièces à commander, à préparer, bons de livraison, retours et consignes.
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Pièces & Livraisons" }).click();
  await expect(page.getByRole("heading", { name: "Pièces & Livraisons" })).toBeVisible();
  const onglets = await page.getByRole("navigation", { name: "Pièces et livraisons" }).getByRole("link").allTextContents();
  expect(onglets.map((t) => t.replace(/\d+$/, ""))).toEqual(["Pièces à commander", "Pièces à préparer", "Bons de livraison", "Retours et consignes"]);
});

test("21. devis : descriptif d'une ligne de tarif, modifiable et conservé", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/devis/nouveau");
  await page.getByLabel("Type de devis").selectOption("PIECE");
  await page.getByLabel("Rechercher un client", { exact: true }).fill("Sophie");
  await page.getByRole("option", { name: /Sophie Leroy/ }).first().click();
  await page.locator('select[aria-label="Ajouter : Main d\'œuvre"]').selectOption({ index: 1 });
  await page.getByRole("button", { name: "Ajouter un descriptif" }).click();
  await page.getByLabel(/Descriptif de/).fill("Diagnostic complet du circuit de freinage.\nEssai routier inclus.\nPlaquettes E2E-PLA");
  // Une référence du stock tapée dans le descriptif est proposée : un clic la rattache (déduite du stock à la validation).
  await page.getByRole("button", { name: /Rattacher E2E-PLAQ/ }).click();
  await page.getByLabel("Quantité de E2E-PLAQ").fill("2");
  await page.getByRole("button", { name: "Enregistrer en brouillon" }).click();
  await expect(page).toHaveURL(/\/devis\/[a-z0-9]+$/);
  await expect(page.getByLabel(/Descriptif de/)).toHaveValue("Diagnostic complet du circuit de freinage.\nEssai routier inclus.\nPlaquettes E2E-PLA");
  await expect(page.getByLabel("Quantité de E2E-PLAQ")).toHaveValue("2");
  // L'envoi par e-mail demande toujours une confirmation.
  await page.getByRole("button", { name: "Envoyer par e-mail" }).click();
  await expect(page.getByRole("dialog").getByText(/Envoyer « Devis » \?/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Annuler" }).click();
});

test("22. multi-garages : lien d'inscription, données séparées, Super Admin (suspension, suppression)", async ({ page }) => {
  // Sans lien : pas d'inscription possible.
  await page.goto("/login");
  await expect(page.getByRole("link", { name: "Créer mon garage" })).toHaveCount(0);
  await page.goto("/inscription");
  await expect(page.getByText(/se fait avec le lien personnel/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Créer mon garage" })).toHaveCount(0);

  // Le Super Admin crée un lien d'inscription (Brevo non configuré ici : lien à copier).
  await page.goto("/super-admin/login");
  await page.getByLabel("Adresse e-mail").fill(E2E.superAdmin.email);
  await page.getByLabel("Mot de passe").fill(E2E.superAdmin.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.getByRole("button", { name: "Envoyer un lien d'inscription" }).click();
  const inv = page.getByRole("dialog");
  await inv.getByLabel("E-mail du garagiste").fill("tess@testeur.fr");
  await inv.getByLabel(/Nom du garage/).fill("Garage Testeur");
  await inv.getByRole("button", { name: "Créer et envoyer le lien" }).click();
  await expect(page.getByText(/aucun e-mail n'est parti/)).toBeVisible();
  const lien = await page.getByLabel("Lien à copier").inputValue();
  expect(lien).toMatch(/\/inscription\?jeton=/);
  await page.getByRole("button", { name: "Fermer" }).click();
  await expect(page.getByRole("row", { name: /tess@testeur\.fr/ }).getByText("En attente")).toBeVisible();
  await page.getByRole("button", { name: "Déconnexion" }).click();
  await expect(page).toHaveURL(/\/super-admin\/login/);

  // Inscription avec le lien : nom pré-rempli, e-mail imposé, accès immédiat, garage vide.
  await page.goto(lien);
  await expect(page.getByLabel("Nom du garage")).toHaveValue("Garage Testeur");
  await expect(page.getByLabel("E-mail de connexion")).toHaveValue("tess@testeur.fr");
  await page.getByLabel("Adresse").fill("5 avenue du Test, 13000 Marseille");
  await page.getByLabel("Téléphone").fill("04 91 00 00 00");
  await page.getByLabel("E-mail du garage").fill("contact@testeur.fr");
  await page.getByLabel("SIRET").fill("123 456 789 01234");
  await page.getByLabel("Prénom").fill("Tess");
  await page.getByLabel("Nom", { exact: true }).fill("Teur");
  await page.getByLabel("Mot de passe").fill("Testeur-passw0rd-123");
  await page.getByRole("button", { name: "Créer mon garage" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/clients");
  await expect(page.getByText("Sophie Leroy")).toHaveCount(0);
  await page.goto("/stock");
  await expect(page.getByText("E2E-PLAQ")).toHaveCount(0);
  await page.goto("/parametres?onglet=fiche");
  await expect(page.getByLabel("Nom de la catégorie 1")).toHaveValue("État des pneus");
  // Accès direct à un devis du Garage E2E par son adresse : introuvable.
  const autre = await page.evaluate(async () => (await fetch("/api/devis?q=DEV")).json());
  expect(autre.data).toEqual([]);
  await logout(page);

  // Super Admin : connexion dédiée, liste des garages, suspension.
  await page.goto("/super-admin/login");
  await page.getByLabel("Adresse e-mail").fill(E2E.superAdmin.email);
  await page.getByLabel("Mot de passe").fill(E2E.superAdmin.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: "Super Admin · Garages" })).toBeVisible();
  await expect(page.getByText(/Cloisonnement PostgreSQL \(RLS\)/)).toBeVisible();
  await expect(page.getByRole("table", { name: "Liens d'inscription" }).getByRole("row", { name: /tess@testeur\.fr/ }).getByText("Utilisé")).toBeVisible();
  const ligne = page.getByRole("table", { name: "Garages" }).getByRole("row", { name: /Garage Testeur/ });
  await expect(ligne.getByText("tess@testeur.fr")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await ligne.getByRole("button", { name: "Suspendre" }).click();
  await expect(page.getByText("Garage suspendu")).toBeVisible();
  await expect(ligne.getByText("Suspendu")).toBeVisible();
  // Le Super Admin n'ouvre pas les données des garages.
  await page.goto("/clients");
  await expect(page).not.toHaveURL(/\/clients$/);
  await page.goto("/super-admin");
  await page.getByRole("button", { name: "Déconnexion" }).click();
  await expect(page).toHaveURL(/\/super-admin\/login/);

  // Garage suspendu : connexion refusée.
  await page.goto("/login");
  await page.getByLabel("Adresse e-mail").fill("tess@testeur.fr");
  await page.getByLabel("Mot de passe").fill("Testeur-passw0rd-123");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByText("Identifiants incorrects.")).toBeVisible();

  // Suppression par le Super Admin (confirmation par le nom exact).
  await page.goto("/super-admin/login");
  await page.getByLabel("Adresse e-mail").fill(E2E.superAdmin.email);
  await page.getByLabel("Mot de passe").fill(E2E.superAdmin.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.getByRole("button", { name: "Supprimer Garage Testeur" }).click();
  const d = page.getByRole("dialog");
  await expect(d.getByRole("button", { name: "Supprimer définitivement" })).toBeDisabled();
  await d.getByLabel(/Tapez le nom du garage/).fill("Garage Testeur");
  await d.getByRole("button", { name: "Supprimer définitivement" }).click();
  await expect(page.getByText("« Garage Testeur » supprimé")).toBeVisible();
  await expect(page.getByRole("table", { name: "Garages" }).getByRole("row", { name: /Garage Testeur/ })).toHaveCount(0);
  await expect(page.getByRole("row", { name: /Garage E2E/ })).toBeVisible();
});

test("23. devis : section avec son total, conservée à l'enregistrement", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/devis/nouveau");
  await page.getByLabel("Type de devis").selectOption("PIECE");
  await page.getByLabel("Rechercher un client", { exact: true }).fill("Sophie");
  await page.getByRole("option", { name: /Sophie Leroy/ }).first().click();
  // Section vide : refusée.
  await page.getByRole("button", { name: "Section", exact: true }).click();
  await page.getByLabel("Titre de la section").fill("Freinage");
  await page.getByRole("button", { name: "Enregistrer en brouillon" }).click();
  await expect(page.getByText("La section « Freinage » ne contient aucune ligne.")).toBeVisible();
  // Une ligne ajoutée se place sous la section : total de la section affiché.
  await page.locator('select[aria-label="Ajouter : Main d\'œuvre"]').selectOption({ index: 1 });
  await expect(page.getByText("Total Freinage")).toBeVisible();
  await page.getByRole("button", { name: "Enregistrer en brouillon" }).click();
  await expect(page).toHaveURL(/\/devis\/[a-z0-9]+$/);
  await expect(page.getByLabel("Titre de la section")).toHaveValue("Freinage");
  await expect(page.getByText("Total Freinage")).toBeVisible();
});

test("24. planning : rendez-vous rapide en texte libre, puis client créé à la volée ; facture : nouveau client", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/rendez-vous");
  await page.getByRole("button", { name: "Nouveau RDV" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Rendez-vous (texte libre)").fill("M. Rapide, Clio, freins");
  await d.getByRole("combobox", { name: "Collaborateur" }).click();
  await d.getByRole("option", { name: "Youssef Amrani" }).click();
  await d.getByLabel("Début").fill("18:00");
  await d.getByLabel("Fin").fill("19:00");
  await d.getByRole("button", { name: "Créer le rendez-vous" }).click();
  await expect(page.getByText("Rendez-vous créé")).toBeVisible();
  await page.getByText("M. Rapide, Clio, freins").first().click();
  await expect(page.getByText(/Rendez-vous rapide : aucun client rattaché/)).toBeVisible();
  await page.getByRole("button", { name: "Modifier" }).click();
  const m = page.getByRole("dialog");
  await m.getByRole("button", { name: "Nouveau client" }).click();
  await m.getByLabel("Prénom", { exact: true }).fill("Paul");
  await m.getByLabel("Nom", { exact: true }).fill("Rapide");
  await m.getByLabel("Téléphone").fill("06 00 00 00 01");
  await m.getByRole("button", { name: "Créer le client" }).click();
  await expect(m.getByText("Paul Rapide")).toBeVisible();
  await m.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Rendez-vous modifié")).toBeVisible();

  await page.goto("/factures/nouvelle");
  await page.getByRole("button", { name: "Nouveau client" }).click();
  const f = page.getByRole("dialog");
  await f.getByLabel("Type de client").selectOption("PRO");
  await f.getByLabel("Société").fill("Transports Rapides");
  await f.getByLabel("E-mail (facultatif)").fill("compta@rapides.fr");
  await f.getByRole("button", { name: "Créer le client" }).click();
  await expect(page.getByText("Transports Rapides")).toBeVisible();
});

test("25. atelier : sortie d'une pièce pour le garage (menu à part), visible par le Magasin", async ({ page }) => {
  await login(page, E2E.mecanicien.email, E2E.mecanicien.password);
  await page.getByRole("link", { name: "Sortie de pièces" }).click();
  await expect(page).toHaveURL(/\/sorties$/);
  await page.getByLabel("Rechercher la pièce").fill("E2E-PLAQ");
  await page.getByRole("option", { name: /E2E-PLAQ/ }).click();
  await page.getByLabel("Quantité").fill("50");
  await expect(page.getByText(/Stock insuffisant/)).toBeVisible();
  await page.getByLabel("Motif (facultatif)").fill("Essai atelier");
  await page.getByRole("button", { name: "Enregistrer la sortie" }).click();
  await expect(page.getByText(/Sortie enregistrée/)).toBeVisible();
  await expect(page.getByRole("cell", { name: "Essai atelier" })).toBeVisible();
  await logout(page);

  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/stock");
  await page.getByRole("link", { name: "Sorties garage" }).click();
  await expect(page.getByRole("cell", { name: "Essai atelier" })).toBeVisible();
});

test("26. tableau de bord : chiffres en bandeau, Pièces à commander en premier, planning 3 jours / Semaine retenu", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);
  await page.goto("/dashboard");
  await expect(page.getByText("Chiffre d'affaires du mois")).toBeVisible();
  const titres = await page.locator("[data-slot=card-title]").allTextContents();
  expect(titres.indexOf("Pièces à commander")).toBeGreaterThanOrEqual(0);
  expect(titres.indexOf("Pièces à commander")).toBeLessThan(titres.indexOf("Planning"));
  expect(titres.indexOf("Planning")).toBeLessThan(titres.indexOf("À traiter"));
  // La sortie du parcours 25 (sous le seuil d'alerte) est à commander.
  await expect(page.getByRole("row", { name: /E2E-PLAQ/ })).toBeVisible();

  // 3 jours par défaut, puis Semaine du lundi au samedi ; le choix est retenu.
  await expect(page.locator(".rbc-time-header .rbc-header")).toHaveCount(3);
  await page.getByRole("button", { name: "Semaine", exact: true }).click();
  await expect(page).toHaveURL(/planning=semaine/);
  await expect(page.locator(".rbc-time-header .rbc-header")).toHaveCount(6);
  await page.goto("/dashboard");
  await expect(page.locator(".rbc-time-header .rbc-header")).toHaveCount(6);
  await page.getByRole("button", { name: "3 jours", exact: true }).click();
  await expect(page.locator(".rbc-time-header .rbc-header")).toHaveCount(3);

  // Création d'un rendez-vous depuis le tableau de bord.
  await page.getByRole("button", { name: "Nouveau RDV" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Nouveau rendez-vous" })).toBeVisible();
});

test("27. devis à traiter (onglets), pièces à préparer (menu Gestion), commande d'une pièce, avoir", async ({ page }) => {
  await login(page, E2E.secretariat.email, E2E.secretariat.password);

  // Menu Gestion : pièces à préparer, livraisons et commandes, retours et consignes, stocks, puis le reste.
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  const liens = await nav.getByRole("link").allTextContents();
  const pos = (t: string) => liens.findIndex((x) => x.includes(t));
  expect(pos("Pièces & Livraisons")).toBeGreaterThan(-1);
  expect(pos("Pièces & Livraisons")).toBeLessThan(pos("Stocks"));
  expect(pos("Stocks")).toBeLessThan(pos("Relances"));

  // Devis à traiter : texte libre, puis « Faire le devis » pré-rempli.
  await page.goto("/devis");
  await expect(page.getByRole("link", { name: /À traiter/ })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Devis à traiter" }).click();
  await page.getByLabel("Demande").fill("M. Petit, 4 pneus 205/55 R16");
  await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Devis à traiter enregistré")).toBeVisible();
  await expect(page.getByRole("cell", { name: "M. Petit, 4 pneus 205/55 R16" })).toBeVisible();
  await page.getByRole("link", { name: "Faire le devis" }).first().click();
  await expect(page).toHaveURL(/\/devis\/nouveau\?demande=/);
  await expect(page.getByText(/Devis à traiter : M. Petit/)).toBeVisible();
  await page.goto("/devis?onglet=brouillons");
  await expect(page.getByRole("link", { name: /Brouillons/ })).toHaveAttribute("aria-current", "page");

  // Pièces à préparer : deux colonnes, impression de l'OR ou du BL.
  await page.goto("/pieces-livraisons?onglet=preparer");
  await expect(page.getByText("Mécanique (rendez-vous)")).toBeVisible();
  await expect(page.getByText("Vente de pièces (remise au client)")).toBeVisible();

  // Pièces à commander : « Statut ▾ » → commandée, livraison J+1.
  await page.goto("/pieces-livraisons?onglet=commander");
  const commander = page.getByRole("button", { name: /^Statut / }).first();
  if (await commander.isVisible()) {
    await commander.click();
    await page.getByRole("menuitem", { name: /livraison J\+1/ }).click();
    await expect(page.getByText(/commandée · livraison demain/)).toBeVisible();
  }

  // Avoir sur une facture émise.
  await page.goto("/factures");
  await page.getByRole("link", { name: /FAC-\d{4}-0001/ }).click();
  await page.getByRole("button", { name: "Créer un avoir" }).click();
  const d = page.getByRole("dialog");
  await d.getByRole("checkbox").first().check();
  await d.getByRole("button", { name: "Émettre l'avoir" }).click();
  const confirmer = d.getByRole("button", { name: /Oui, remettre en stock/ });
  if (await confirmer.isVisible()) await confirmer.click();
  await expect(page.getByText(/Avoir AV-\d{4}-0001 émis/)).toBeVisible();
  await expect(page.getByText(/AV-\d{4}-0001 · −/)).toBeVisible();
});

test("28. objectifs et graphiques du tableau de bord, « Préparé » avec confirmation, suppression d'un brouillon", async ({ page }) => {
  await login(page, E2E.admin.email, E2E.admin.password);
  // Objectifs : le TTC se calcule depuis le HT.
  await page.goto("/parametres?onglet=objectifs");
  await page.getByLabel("Objectif par semaine HT").fill("1000");
  await expect(page.getByLabel("Objectif par semaine TTC")).toHaveValue("1200");
  await page.getByLabel("Objectif par mois HT").fill("4000");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Objectifs enregistrés")).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByRole("progressbar", { name: "Objectif cette semaine" })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Objectif ce mois-ci" })).toBeVisible();
  await expect(page.getByText(/Répartition du chiffre d'affaires/)).toBeVisible();
  await expect(page.getByText(/Chiffre d'affaires par semaine/)).toBeVisible();

  // Pièces à préparer : « Préparé » demande confirmation, puis la ligne quitte la liste.
  await page.goto("/pieces-livraisons?onglet=preparer");
  const actions = page.getByRole("button", { name: /^Action / });
  const avant = await actions.count();
  if (avant > 0) {
    await actions.first().click();
    await page.getByRole("menuitem", { name: "En cours de préparation" }).click();
    await expect(page.getByText("En cours de préparation", { exact: true }).first()).toBeVisible();
    await actions.first().click();
    await page.getByRole("menuitem", { name: "Préparé" }).click();
    await page.getByRole("button", { name: "Oui, c'est préparé" }).click();
    await expect(page.getByText("Préparation terminée")).toBeVisible();
    await expect(actions).toHaveCount(avant - 1);
  }

  // Devis : supprimer un brouillon depuis l'onglet « Brouillons ».
  await page.goto("/devis?onglet=brouillons");
  const menus = page.getByRole("button", { name: /^Actions DEV-/ });
  const nb = await menus.count();
  expect(nb).toBeGreaterThan(0);
  await menus.first().click();
  await page.getByRole("menuitem", { name: "Supprimer le brouillon" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Brouillon supprimé")).toBeVisible();
  await expect(menus).toHaveCount(nb - 1);
});
