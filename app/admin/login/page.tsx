import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isSetupComplete } from "@/lib/auth/guard";
import { getAuth } from "@/lib/auth/session";
import { getSettings } from "@/lib/settings";
import { Icon } from "@/components/ui/Icon";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};

export default async function LoginPage() {
  if (!(await isSetupComplete())) redirect("/admin/setup");
  if (await getAuth()) redirect("/admin");

  const settings = await getSettings();

  return (
    <main className="min-h-dvh flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <header className="mb-6 text-center">
          <Icon name="lock" size={22} className="mx-auto text-accent mb-3" />
          <h1 className="text-lg font-semibold text-ink">
            {settings.siteTitle}
          </h1>
          <p className="text-xs text-ink-muted mt-1">
            Sign in to change the rack.
          </p>
        </header>

        <LoginForm />

        <p className="mt-5 text-center text-xs">
          <Link
            href="/"
            className="text-ink-muted hover:text-accent transition-colors"
          >
            ← Back to the rack
          </Link>
        </p>
      </div>
    </main>
  );
}
