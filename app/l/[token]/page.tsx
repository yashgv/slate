import type { Metadata } from "next";
import { Studio } from "@/components/studio/Studio";
import { resolveShare } from "@/lib/shares";
import * as store from "@/lib/store";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

/** Public links may be indexed; unlisted, revoked and expired ones never are. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const link = resolveShare((await params).token, "lesson");
  if (!link) return { title: "Link not available", robots: { index: false, follow: false } };
  const lesson = await store.read(link.resourceId).catch(() => null);
  const title = lesson?.plan?.title ?? "A Slate lesson";
  return {
    title,
    description: lesson?.plan?.insight || undefined,
    robots: link.mode === "public" ? { index: true, follow: true } : { index: false, follow: false },
  };
}

/**
 * A lesson opened through a share link: the Studio, read-only. The token goes
 * with every request the page makes; a revoked or expired link shows a plain
 * "turned off" message instead of the lesson.
 */
export default async function SharedLessonPage({ params }: Props) {
  const { token } = await params;
  const link = resolveShare(token, "lesson");
  // An unknown token still renders Studio, which shows the "link turned off" state.
  return <Studio id={link?.resourceId ?? "unavailable0"} shareToken={token} />;
}
