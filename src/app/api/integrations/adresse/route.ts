import { z } from "zod";
import { route } from "@/lib/api";
import { rechercherAdresses } from "@/lib/integrations/adresse";

/** Suggestions d'adresses pendant la frappe (tout utilisateur connecté). */
export const GET = route({ query: z.object({ q: z.string().trim().max(200).default("") }) }, async ({ query }) => rechercherAdresses(query.q));
