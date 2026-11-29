import type { Metadata } from "next";
import { APP_NAME } from "@/lib/app";
import { SuperAdminLoginForm } from "@/components/super-admin/login-form";

export const metadata: Metadata = { title: "Super Admin" };

export default function SuperAdminLoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8">
        {/* eslint-disable-next-line @next/next/no-img-element -- logo SVG statique */}
        <img src="/logo.svg" alt={APP_NAME} className="mb-8 h-12 w-auto" />
        <h1 className="text-xl font-semibold">Super Admin</h1>
        <p className="mb-6 mt-1 text-sm text-muted-foreground">Gestion des garages de la plateforme. Ce compte n&apos;a accès à aucune donnée des garages.</p>
        <SuperAdminLoginForm />
      </div>
    </div>
  );
}
