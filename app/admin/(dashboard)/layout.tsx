import { requireAdmin } from "@/lib/auth/guard";
import { getSettings } from "@/lib/settings";
import { loadLab } from "@/lib/lab/query";
import { buildNavRecents } from "@/lib/admin/navRecents";
import { AdminShell } from "@/components/admin/AdminShell";

/**
 * The authorisation boundary for the config tool.
 *
 * `requireAdmin` redirects when there is no valid session, and because every
 * protected page renders inside this layout there is no route that can forget
 * to call it. Mutations are guarded separately by `adminAction`, since a server
 * action does not run through a layout at all.
 */
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await requireAdmin();
  const settings = await getSettings();

  // `loadLab` is memoised per request, so on the pages that render from the
  // lab anyway this costs nothing — the page and the sidebar share one read.
  const lab = await loadLab();

  return (
    <AdminShell
      username={auth.user.username}
      siteTitle={settings.siteTitle}
      recents={buildNavRecents(lab)}
    >
      {children}
    </AdminShell>
  );
}
