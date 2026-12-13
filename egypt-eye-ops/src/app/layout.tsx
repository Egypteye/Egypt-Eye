import type { Metadata, Viewport } from "next";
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
  themeColor: "#1b2a20",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-sand-dim text-ink antialiased">{children}</body>
    </html>
  );
}
