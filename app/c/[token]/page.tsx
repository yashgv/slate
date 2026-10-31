import type { Metadata } from "next";
import Link from "next/link";
import { FlaskConical, PlayCircle } from "lucide-react";
import { Lockup } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { labById } from "@/lib/labs";
import { principal } from "@/lib/access";
import { collectionOwners, getCollection, recordView } from "@/lib/library";
import { countView, createShare, linksFor, resolveShare } from "@/lib/shares";
import * as store from "@/lib/store";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const link = resolveShare((await params).token, "collection");
  const c = link ? getCollection(link.resourceId, null) : null;
  if (!c) return { title: "Link not available", robots: { index: false, follow: false } };
  return { title: c.name, description: c.description || undefined, robots: link!.mode === "public" ? { index: true } : { index: false, follow: false } };
}

/**
 * A shared collection: its name, description and items. A lesson inside it
 * opens through a link of its own, minted here for the collection's owner on
 * first view (same mode, never outliving the collection's link), so sharing a
 * collection never exposes a lesson the owner later deletes or revokes.
 */
export default async function SharedCollectionPage({ params }: Props) {
  const { token } = await params;
  const link = resolveShare(token, "collection");
  const c = link ? getCollection(link.resourceId, null) : null;
  if (!link || !c) {
    return (
      <main id="main" className="mx-auto max-w-md px-6 py-24 text-center">
        <Lockup />
        <p className="t-h2 mt-8">This link doesn&apos;t work any more.</p>
        <p className="mt-2 text-sm text-muted-foreground">It may have been turned off, or it expired. Ask the person who shared it for a new one.</p>
      </main>
    );
  }
  countView(link.id);
  const owners = collectionOwners(c.id);
  // Kept for "Shared with me" (only for visitors who are not the owner: the view query filters by link owner).
  const viewer = await principal().catch(() => null);
  if (viewer) recordView(viewer.ownerId, { type: "collection", id: c.id }, c.name, link.id);

  const items = await Promise.all(
    c.items.map(async (it) => {
      if (it.type === "lab") {
        const lab = labById(it.id);
        return lab ? { key: "lab" + it.id, title: lab.title, note: lab.question, href: "/app/lab/" + lab.id, icon: "lab" as const } : null;
      }
      if (it.type !== "lesson") return null;
      const lesson = await store.read(it.id).catch(() => null);
      // Defence in depth: items are checked when added, and only the collection owner's lessons are shown.
      if (!lesson || !owners.includes(lesson.owner)) return null;
      // Reuse a live link to this lesson with the same reach, or mint one bounded by the collection's link.
      const existing = linksFor({ type: "lesson", id: it.id }).find((l) => l.active && l.mode === link.mode && (!link.expiresAt || (l.expiresAt && l.expiresAt <= link.expiresAt)));
      const days = link.expiresAt ? Math.max(1, Math.ceil((Date.parse(link.expiresAt) - Date.now()) / 86_400_000)) : null;
      const lessonLink = existing ?? createShare(lesson.owner, { type: "lesson", id: it.id }, { mode: link.mode, expiresInDays: days });
      return { key: "lesson" + it.id, title: lesson.plan?.title ?? lesson.prompt.slice(0, 80), note: lesson.plan?.insight ?? "", href: "/l/" + lessonLink.token, icon: "lesson" as const };
    }),
  );

  return (
    <main id="main" className="mx-auto max-w-3xl px-4 pb-20 pt-8 sm:px-8">
      <div className="flex items-center justify-between">
        <Link href="/" aria-label="Slate home">
          <Lockup />
        </Link>
        <Button asChild variant="brand" size="sm">
          <Link href="/app">Try Slate</Link>
        </Button>
      </div>
      <p className="t-meta mt-12">Shared collection</p>
      <h1 className="t-h1 mt-2">{c.name}</h1>
      {c.description && <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{c.description}</p>}
      <ol className="mt-8 space-y-3">
        {items.filter(Boolean).map((it, i) => (
          <li key={it!.key}>
            <Link href={it!.href} className="flex items-start gap-3 rounded-xl bg-card p-4 elev-1 transition-shadow hover:elev-2">
              <span className="figure mt-0.5 text-sm text-muted-foreground">{i + 1}</span>
              {it!.icon === "lab" ? <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> : <PlayCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
              <span className="min-w-0">
                <span className="block font-medium">{it!.title}</span>
                {it!.note && <span className="mt-0.5 block text-sm text-muted-foreground">{it!.note}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  );
}
