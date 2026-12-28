import type { Metadata } from "next";
import { headers } from "next/headers";
import { Atkinson_Hyperlegible_Mono, Atkinson_Hyperlegible_Next, Gabarito } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import { BRAND } from "@/lib/brand";
import { THEME_SCRIPT } from "@/lib/theme";

// Atkinson Hyperlegible keeps 1, l and I apart from the back of a classroom. Gabarito, Portuguese for "answer key", does the talking.
const sans = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-sans", display: "swap", adjustFontFallback: false });
const mono = Atkinson_Hyperlegible_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap", adjustFontFallback: false });
const display = Gabarito({ subsets: ["latin"], variable: "--font-display", display: "swap", adjustFontFallback: false });

export const metadata: Metadata = {
  // Absolute URLs for share images and canonicals: set SITE_URL in production.
  metadataBase: new URL(process.env.SITE_URL || "http://localhost:3000"),
  title: { default: "Slate", template: "%s · Slate" },
  description: BRAND.promise,
  applicationName: "Slate",
  keywords: ["maths warm-up", "formative assessment", "misconceptions", "maths teachers", "starter activity", "algebra", "visual explanations", "interactive simulations"],
  openGraph: { type: "website", siteName: "Slate", title: "Slate · " + BRAND.tagline, description: BRAND.short },
  twitter: { card: "summary_large_image", title: "Slate · " + BRAND.tagline, description: BRAND.short },
};

export const viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFCB1F" },
    { media: "(prefers-color-scheme: dark)", color: "#0E1F20" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The CSP nonce from middleware.ts: the one inline script must carry it.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    // The theme script sets the class before first paint; React would otherwise warn about it.
    <html lang="en" className={`${sans.variable} ${mono.variable} ${display.variable}`} suppressHydrationWarning>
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
