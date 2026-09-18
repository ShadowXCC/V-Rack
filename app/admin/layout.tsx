import type { Metadata } from "next";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/**
 * Bare passthrough. The session check lives in the (dashboard) route group's
 * layout so that /admin/login and /admin/setup — which must render for a
 * signed-out visitor — sit outside it and cannot accidentally inherit it.
 */
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
