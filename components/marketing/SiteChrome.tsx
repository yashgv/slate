import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Lockup } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";

const LINKS = [
  { href: "/#how", label: "How it works" },
  { href: "/#example", label: "Motion and Lab" },
  { href: "/#trace", label: "Trace" },
  { href: "/gallery", label: "Gallery" },
  { href: "/#scope", label: "What works today" },
  { href: "/#privacy", label: "Privacy" },
];

export function SiteNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-xl">
      <nav className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6" aria-label="Main">
        <Link href="/" aria-label="Slate home" className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Lockup uid="nav" />
        </Link>
        <ul className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">{l.label}</a>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-2">
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex"><Link href="/app/settings#account">Sign in</Link></Button>
          <Button asChild variant="brand" size="sm"><Link href="/app">Start exploring <ArrowRight className="h-3.5 w-3.5" /></Link></Button>
        </div>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Lockup uid="footer" />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">{BRAND.tagline}</p>
        </div>
        <FooterCol title="Product" links={[["/app", "Explore"], ["/app/trace", "Trace"], ["/app/lab", "Lab"], ["/app/studio", "Motion Studio"], ["/gallery", "Gallery"], ["/app/practice", "Practice"]]} />
        <FooterCol title="Learn" links={[["/#how", "How it works"], ["/#example", "Motion and Lab"], ["/#scope", "What works today"]]} />
        <FooterCol title="Trust" links={[["/privacy", "Privacy"], ["/privacy#accessibility", "Accessibility"], ["/privacy#contact", "Contact"]]} />
      </div>
      <div className="border-t border-border">
        <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-muted-foreground sm:px-6">
          Steps checked by Slate&apos;s own evaluator · Animations rendered with Manim Community · Private unless you share it
        </p>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">{title}</p>
      <ul className="mt-4 space-y-2.5">
        {links.map(([href, label]) => (
          <li key={href}><Link href={href} className="text-sm text-foreground/80 transition-colors hover:text-foreground">{label}</Link></li>
        ))}
      </ul>
    </div>
  );
}
