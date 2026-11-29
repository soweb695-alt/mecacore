/** Nom du cookie de session NextAuth (préfixe « __Secure- » en HTTPS). Partagé par l'authentification et le contexte garage. */
export const NOM_COOKIE_SESSION = process.env.NEXTAUTH_URL?.startsWith("https://") ? "__Secure-next-auth.session-token" : "next-auth.session-token";
