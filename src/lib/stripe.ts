// Préparation de l'abonnement Stripe (aucun paiement pour l'instant) : variables d'environnement attendues.
// STRIPE_SECRET_KEY        clé secrète (sk_live_… / sk_test_…)
// STRIPE_WEBHOOK_SECRET    secret de signature des webhooks (whsec_…)
// STRIPE_PRICE_ID          tarif de l'abonnement mensuel (price_…)
// NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY  clé publique (pk_…)
export const VARIABLES_STRIPE = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID", "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"] as const;

/** Variables Stripe manquantes (liste vide : prêt à brancher le paiement). */
export function stripeManquant(): string[] {
  return VARIABLES_STRIPE.filter((v) => !process.env[v]?.trim());
}
