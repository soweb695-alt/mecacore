import { AppShell } from "@/components/layout/app-shell";
import { ParametresProvider } from "@/components/parametres-context";
import { db } from "@/lib/db";
import { parametresClient } from "@/lib/parametres";
import { navFor, ROLE_LABELS } from "@/lib/permissions";
import { compteursMenu } from "@/lib/services/compteurs-menu";
import { requireUser } from "@/lib/session";
import { garageCourant } from "@/lib/tenant";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [params, parametres] = await Promise.all([db.parametreGarage.findUnique({ where: { tenantId: await garageCourant() }, select: { nomGarage: true } }), parametresClient()]);
  // Compteurs de ce qui attend (devis à traiter, impayés, pièces à préparer…), à côté de l'icône de chaque menu.
  const compteurs = await compteursMenu(user);
  const items = navFor(user).map(({ href, label, icon, group }) => ({ href, label, icon, group, badge: compteurs[href]?.n || undefined, badgeTon: compteurs[href]?.ton, badgeLibelle: compteurs[href]?.libelle }));

  return (
    <AppShell
      items={items}
      role={user.role}
      garage={params?.nomGarage ?? "Garage"}
      user={{
        name: `${user.firstName} ${user.lastName}`,
        initials: `${user.firstName[0] ?? ""}${user.lastName[0] ?? ""}`.toUpperCase(),
        roleLabel: ROLE_LABELS[user.role],
      }}
    >
      <ParametresProvider valeur={parametres}>{children}</ParametresProvider>
    </AppShell>
  );
}
