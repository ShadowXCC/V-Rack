import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { getSettings } from "@/lib/settings";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "V-Rack",
    template: "%s · V-Rack",
  },
  description:
    "A self-hosted virtual rack: what is running in this homelab, down to the hardware, the operating systems and the services on top.",
  applicationName: "V-Rack",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#161a20" },
    { media: "(prefers-color-scheme: light)", color: "#f5f6f8" },
  ],
  width: "device-width",
  initialScale: 1,
};

export const THEME_COOKIE = "vrack_theme";

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // The theme is resolved on the server from a cookie rather than in a client
  // effect, so the first paint is already correct and there is no flash of the
  // wrong theme on reload.
  //
  // With no cookie the hoster's chosen default decides. That setting has always
  // been editable and round-tripped through a backup while nothing read it, so
  // a first visit was dark whatever the admin had picked. A visitor who uses
  // the toggle still wins: their cookie is checked first.
  const store = await cookies();
  const chosen = store.get(THEME_COOKIE)?.value;
  const theme =
    chosen === "light" || chosen === "dark"
      ? chosen
      : (await getSettings()).defaultTheme;

  return (
    <html lang="en" data-theme={theme} suppressHydrationWarning>
      <body className="min-h-dvh bg-surface-0 text-ink antialiased">
        {children}
      </body>
    </html>
  );
}
