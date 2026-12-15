import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Egypt Eye Ops", template: "%s · Egypt Eye Ops" },
  description: "Clients, bookings and the daily operations view for Egypt Eye Travel & Tours.",
  // An internal tool: it should never appear in a search engine.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f5ee" },
    { media: "(prefers-color-scheme: dark)", color: "#121614" },
  ],
};

// The theme is read from the person's cookie on the server, so the very first
// byte of every page already carries the right colours: nothing flashes.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en" data-theme={theme}>
      <body className="min-h-screen bg-sand-dim text-ink antialiased">{children}</body>
    </html>
  );
}
