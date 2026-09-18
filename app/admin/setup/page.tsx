import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isSetupComplete } from "@/lib/auth/guard";
import { SetupForm } from "./SetupForm";

export const metadata: Metadata = {
  title: "Set up V-Rack",
  robots: { index: false, follow: false },
};

export default async function SetupPage() {
  if (await isSetupComplete()) redirect("/admin/login");

  return (
    <main className="min-h-dvh flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <header className="mb-6 text-center">
          <h1 className="text-xl font-semibold text-ink">Set up V-Rack</h1>
          <p className="text-xs text-ink-muted mt-1.5 leading-relaxed">
            One account runs this instance. Nothing here is sent anywhere — the
            credentials live in the SQLite file beside the app.
          </p>
        </header>
        <SetupForm />
      </div>
    </main>
  );
}
