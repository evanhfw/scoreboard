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
    default: "PitchPulse — Football Superapp",
    template: "%s • PitchPulse",
  },
  description:
    "Live scores, 2D match tracker, analytics, AI insights, dan smart alerts untuk sepak bola Indonesia dan dunia.",
  manifest: "/manifest.json",
  applicationName: "PitchPulse",
  appleWebApp: { capable: true, title: "PitchPulse", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0B0F17",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`dark ${inter.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh bg-background text-foreground antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
