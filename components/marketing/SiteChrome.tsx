import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Lockup } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";

const LINKS = [
  { href: "/#how", label: "How it works" },
  { href: "/#spots", label: "What it spots" },
  { href: "/#scope", label: "What it covers" },
  { href: "/#privacy", label: "Privacy" },
];

export function SiteNav() {
  return (
    <header className="field sticky top-0 z-40">
      <nav className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 md:gap-6 sm:px-6" aria-label="Main">
        <Link href="/" aria-label="Slate home" className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Lockup />
        </Link>
        <ul className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="rounded-md px-3 py-2 text-[15px] font-medium decoration-2 underline-offset-[6px] hover:underline">{l.label}</a>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex items-center sm:gap-2">
          <Button asChild variant="ghost" size="sm" className="gap-1"><Link href="/join" aria-label="Join a class">Join <span className="max-[374px]:hidden">a class</span></Link></Button>
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex"><Link href="/app/settings#account">Sign in</Link></Button>
          <Button asChild variant="brand" size="sm"><Link href="/app/teach">Set up a class <ArrowRight className="hidden h-3.5 w-3.5 sm:block" /></Link></Button>
        </div>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="dark bg-sidebar text-foreground">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Lockup size="lg" />
          <p className="mt-5 max-w-xs leading-relaxed text-muted-foreground">{BRAND.tagline}</p>
        </div>
        <FooterCol title="Product" links={[["/app/teach", "Classroom"], ["/demo", "Sample class"], ["/app", "Explore"], ["/app/trace", "Trace"], ["/app/lab", "Lab"], ["/app/studio", "Motion Studio"], ["/gallery", "Gallery"], ["/app/practice", "Practice"]]} />
        <FooterCol title="Learn" links={[["/#how", "How it works"], ["/#spots", "What it spots"], ["/#scope", "What it covers"]]} />
        <FooterCol title="Trust" links={[["/privacy", "Privacy"], ["/privacy#accessibility", "Accessibility"], ["/privacy#contact", "Contact"]]} />
      </div>
      <div className="border-t border-border">
        <p className="mx-auto max-w-6xl px-4 py-5 text-sm text-muted-foreground sm:px-6">
          Answers are checked by Slate&apos;s own code, not by AI. Animations are rendered with Manim Community.
        </p>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <p className="t-h3">{title}</p>
      <ul className="mt-4 space-y-2.5">
        {links.map(([href, label]) => (
          <li key={href}><Link href={href} className="text-sm text-foreground/80 transition-colors hover:text-foreground">{label}</Link></li>
        ))}
      </ul>
    </div>
  );
}
