import "server-only";
import bcrypt from "bcryptjs";
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { db } from "@/lib/db";
import { clientIp, estBloque, enregistrerEchec, MAX_TENTATIVES_COMPTE, reinitialiser } from "@/lib/rate-limit";
import { NOM_COOKIE_SESSION } from "@/lib/session-cookie";
import { sansCloisonnement } from "@/lib/tenant";
import { loginSchema } from "@/lib/validators/auth";

export const BCRYPT_COST = 12;
const HUIT_HEURES = 8 * 60 * 60;

// Hash factice : comparaison à coût constant même si l'e-mail est inconnu.
let dummyHash: Promise<string> | undefined;
function getDummyHash() {
  dummyHash ??= bcrypt.hash("mot-de-passe-factice", BCRYPT_COST);
  return dummyHash;
}

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: "jwt", maxAge: HUIT_HEURES },
  jwt: { maxAge: HUIT_HEURES },
  pages: { signIn: "/login" },
  cookies: {
    sessionToken: {
      name: NOM_COOKIE_SESSION,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NEXTAUTH_URL?.startsWith("https://") ?? false,
      },
    },
  },
  providers: [
    CredentialsProvider({
      name: "Identifiants",
      credentials: {
        email: { label: "Adresse e-mail", type: "email" },
        password: { label: "Mot de passe", type: "password" },
      },
      async authorize(credentials, req) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;

        // Deux compteurs : par IP (bloque un poste) et par compte (bloque une attaque répartie sur plusieurs IP).
        const cle = `login:${clientIp(req?.headers as Record<string, unknown> | undefined)}`;
        const cleCompte = `login-compte:${parsed.data.email}`;
        if ((await estBloque(cle)) || (await estBloque(cleCompte, MAX_TENTATIVES_COMPTE))) throw new Error("TROP_DE_TENTATIVES");

        // Recherche du compte tous garages confondus (1 e-mail = 1 garage) : seul traitement de connexion hors cloisonnement.
        const user = await sansCloisonnement(() => db.user.findUnique({ where: { email: parsed.data.email }, include: { garage: { select: { statut: true } } } }));
        const ok = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? (await getDummyHash()));
        // Garage suspendu par le Super Admin : connexion refusée (même message, rien n'est révélé).
        if (!user || !ok || !user.isActive || user.garage.statut !== "ACTIF") {
          await enregistrerEchec(cle);
          await enregistrerEchec(cleCompte);
          return null;
        }
        await reinitialiser(cle);
        await reinitialiser(cleCompte);
        return {
          id: user.id,
          email: user.email,
          name: `${user.firstName} ${user.lastName}`,
          role: user.role,
          tenantId: user.tenantId,
        };
      },
    }),
    // Super Admin de la plateforme : compte séparé (table SuperAdmin), page /super-admin/login.
    CredentialsProvider({
      id: "super-admin",
      name: "Super Admin",
      credentials: {
        email: { label: "Adresse e-mail", type: "email" },
        password: { label: "Mot de passe", type: "password" },
      },
      async authorize(credentials, req) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;
        const cle = `super-admin:${clientIp(req?.headers as Record<string, unknown> | undefined)}`;
        if (await estBloque(cle)) throw new Error("TROP_DE_TENTATIVES");
        const sa = await sansCloisonnement(() => db.superAdmin.findUnique({ where: { email: parsed.data.email } }));
        const ok = await bcrypt.compare(parsed.data.password, sa?.passwordHash ?? (await getDummyHash()));
        if (!sa || !ok) {
          await enregistrerEchec(cle);
          return null;
        }
        await reinitialiser(cle);
        // Rôle « ADMIN » pour le typage seulement : aucune donnée de garage n'est accessible (getCurrentUser renvoie null).
        return { id: sa.id, email: sa.email, name: "Super Admin", role: "ADMIN", superAdmin: true };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        // Garage de l'utilisateur : lu par le contexte garage de chaque requête (voir lib/tenant.ts).
        token.tenantId = user.tenantId;
        token.superAdmin = user.superAdmin === true;
      }
      return token;
    },
    async session({ session, token }) {
      if (token?.id) {
        session.user.id = token.id;
        session.user.role = token.role;
        session.user.superAdmin = token.superAdmin === true;
      }
      return session;
    },
  },
};
