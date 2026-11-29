import type { Metadata } from "next";
import { GaragesSuperAdmin } from "@/components/super-admin/garages";
import { listerGarages, protectionBaseActive } from "@/lib/services/garages";
import { listerInvitations } from "@/lib/services/invitations";
import { requireSuperAdmin } from "@/lib/session";
import { stripeManquant } from "@/lib/stripe";

export const metadata: Metadata = { title: "Super Admin · Garages" };

export default async function SuperAdminPage() {
  const sa = await requireSuperAdmin();
  const [garages, invitations, rls] = await Promise.all([listerGarages(), listerInvitations(), protectionBaseActive()]);
  return <GaragesSuperAdmin email={sa.email} garages={garages} invitations={invitations} protectionBase={rls} stripeManquant={stripeManquant()} />;
}
