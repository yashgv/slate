import type { Metadata } from "next";
import { headers } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import { BRAND } from "@/lib/brand";
import { THEME_SCRIPT } from "@/lib/theme";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  // Absolute URLs for share images and canonicals: set SITE_URL in production.
  metadataBase: new URL(process.env.SITE_URL || "http://localhost:3000"),
  title: { default: "Slate", template: "%s · Slate" },
  description: BRAND.promise,
  applicationName: "Slate",
  keywords: ["visual explanations", "Manim", "interactive simulations", "maths", "algorithms", "machine learning", "learn", "explainer video"],
  openGraph: { type: "website", siteName: "Slate", title: "Slate · " + BRAND.tagline, description: BRAND.short },
  twitter: { card: "summary_large_image", title: "Slate · " + BRAND.tagline, description: BRAND.short },
};

export const viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F8FC" },
    { media: "(prefers-color-scheme: dark)", color: "#0E1322" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The CSP nonce from middleware.ts: the one inline script must carry it.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    // The theme script sets the class before first paint; React would otherwise warn about it.
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="bg-page min-h-screen font-sans">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
