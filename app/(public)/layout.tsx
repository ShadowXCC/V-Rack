import { redirect } from "next/navigation";
import { isSetupComplete } from "@/lib/auth/guard";

/**
 * A brand new install has nothing to show and no way in, so every public route
 * redirects to the setup wizard until an account exists.
 */
export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!(await isSetupComplete())) redirect("/admin/setup");
  return children;
}
