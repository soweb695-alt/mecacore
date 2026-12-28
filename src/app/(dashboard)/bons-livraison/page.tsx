import { redirect } from "next/navigation";

/** Ancienne adresse : regroupée dans « Pièces & Livraisons » (les filtres de l'adresse sont conservés). */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const params = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string"));
  params.set("onglet", "livraisons");
  redirect(`/pieces-livraisons?${params.toString()}`);
}
