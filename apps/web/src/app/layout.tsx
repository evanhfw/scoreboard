import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Scoreboard — Football scores and stats",
    template: "%s • Scoreboard",
  },
  description:
    "Track live scores, fixtures, stats and AI match summaries.",
  manifest: "/manifest.json",
  icons: { apple: "/icons/icon-180.png" },
  applicationName: "Scoreboard",
  appleWebApp: { capable: true, title: "Scoreboard", statusBarStyle: "black-translucent" },
  other: { "darkreader-lock": "" },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0B0F17",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh bg-background text-foreground antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
