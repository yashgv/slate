import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { GalleryGrid } from "@/components/gallery/GalleryGrid";
import { SiteFooter, SiteNav } from "@/components/marketing/SiteChrome";
import { Button } from "@/components/ui/button";
import { galleryDomains, listGallery } from "@/lib/gallery";

export const dynamic = "force-dynamic";

const base = process.env.SITE_URL?.replace(/\/+$/, "");

export const metadata: Metadata = {
  title: "Gallery: visual explanations anyone can watch and remix",
  description: "Animated, checked explanations of maths, computer science, AI and physics, made with Slate. Watch one, or remix it into your own.",
  alternates: base ? { canonical: base + "/gallery" } : undefined,
  robots: { index: true, follow: true },
};

/** Every lesson its owner made public: watch it, or remix it into an editable lesson of your own. */
export default async function GalleryPage() {
  const [items, domains] = await Promise.all([listGallery({ limit: 60 }), galleryDomains()]);
  return (
    <div className="min-h-screen">
      <SiteNav />
      <main id="main" className="mx-auto max-w-6xl space-y-10 px-4 py-14 sm:px-6">
        <header className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary">Gallery</p>
            <h1 className="mt-3 font-display text-4xl font-medium tracking-tight sm:text-5xl">Watch it. Remix it. Make it yours.</h1>
            <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
              Explanations people chose to share, with their maths checked. Watching one takes no waiting; remixing copies the
              storyboard and video into your own lesson, ready to change: a different example, a slower pace, another angle.
            </p>
          </div>
          <Button asChild variant="brand"><Link href="/app">Explain something new <ArrowRight className="h-4 w-4" /></Link></Button>
        </header>
        <GalleryGrid initial={items} domains={domains} />
      </main>
      <SiteFooter />
    </div>
  );
}
