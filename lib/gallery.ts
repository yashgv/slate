/**
 * The public gallery: every lesson whose owner made a public share link, with
 * search, domain filters and remix counts.
 *
 * Nothing new becomes public here: the gallery lists exactly what the sitemap
 * already lists (lib/shares.ts publicLinks), and each card opens the lesson
 * through its share link, so revoking the link takes the card down at once.
 *
 * Lesson documents live on disk (lib/store.ts); a card's facts are read from
 * them and kept for a minute, which is plenty for a page of public lessons on
 * one small machine. Remix counts come from the database and are always fresh.
 */
import { DOMAINS, classify, type DomainId } from "./domains";
import { getDb, now } from "./db";
import type { Lesson } from "./lesson";
import { publicLinks, type ShareLink } from "./shares";
import * as store from "./store";

export type GalleryItem = {
  token: string;
  lessonId: string;
  title: string;
  insight: string;
  prompt: string;
  domain: DomainId;
  domainName: string;
  concept: string;
  scenes: number;
  hasVideo: boolean;
  /** Seconds, when there is a video. */
  duration: number | null;
  /** First key frame, served through the share link. */
  thumb: string | null;
  views: number;
  remixes: number;
  createdAt: string;
  remixOf: { token: string; title: string } | null;
};

export type GallerySort = "popular" | "new";

type Card = Omit<GalleryItem, "token" | "views" | "remixes" | "createdAt"> & { text: string };
const cards = new Map<string, { at: number; card: Card | null }>();
const CARD_TTL_MS = 60_000;

function cardOf(l: Lesson): Card | null {
  if (!l.plan) return null;
  // Scenes built from a lab name their experiment (e.g. "riemann"), the surest sign of the topic.
  const reading = classify([l.plan.title, l.prompt, l.plan.insight, ...l.plan.scenes.map((s) => (s.interactive?.kind ?? "") + " " + (s.visual ?? ""))].join(" "));
  const text = [l.plan.title, l.prompt, l.plan.insight, l.plan.story, reading.concept, ...l.plan.scenes.map((s) => s.title + " " + s.goal)]
    .join(" ")
    .toLowerCase();
  return {
    lessonId: l.id,
    title: l.plan.title,
    insight: l.plan.insight ?? "",
    prompt: l.prompt.slice(0, 280),
    domain: reading.domain,
    domainName: DOMAINS[reading.domain].name,
    concept: reading.concept,
    scenes: l.plan.scenes.length,
    hasVideo: Boolean(l.video),
    duration: l.video?.duration ?? null,
    thumb: l.frames[0]?.file ?? null,
    remixOf: l.remixOf ?? null,
    text,
  };
}

async function card(lessonId: string): Promise<Card | null> {
  const hit = cards.get(lessonId);
  if (hit && Date.now() - hit.at < CARD_TTL_MS) return hit.card;
  const lesson = await store.read(lessonId).catch(() => null);
  const c = lesson ? cardOf(lesson) : null;
  cards.set(lessonId, { at: Date.now(), card: c });
  if (cards.size > 2000) for (const [k, v] of cards) if (Date.now() - v.at > CARD_TTL_MS) cards.delete(k);
  return c;
}

/** Forget a lesson's cached card (after its storyboard or video changed). */
export function invalidateCard(lessonId: string) {
  cards.delete(lessonId);
}

const STOP = new Set(
  "a an and are as at be by can do does explain for from how i in into is it me of on or show the this to visual visually what when why with you your".split(" "),
);

/** Lowercase words worth matching, minus filler. */
export function terms(q: string): string[] {
  return [...new Set(q.toLowerCase().match(/[a-z0-9]+/g) ?? [])].filter((t) => t.length > 1 && !STOP.has(t)).slice(0, 12);
}

/** Share of the query's terms the card mentions (a prefix match counts: "derivative" finds "derivatives"). */
function relevance(c: Card, ts: string[]): number {
  if (!ts.length) return 1;
  let found = 0;
  for (const t of ts) if (c.text.includes(t.length > 4 ? t.slice(0, t.length - 1) : t)) found++;
  return found / ts.length;
}

function remixCounts(): Map<string, number> {
  const rows = getDb().prepare("SELECT source_lesson_id AS id, COUNT(*) AS n FROM remixes GROUP BY source_lesson_id").all();
  return new Map(rows.map((r) => [String(r.id), Number(r.n)]));
}

/**
 * Public lessons, newest or most popular first. With `q`, only lessons that
 * mention at least `minMatch` of its terms, best matches first.
 */
export async function listGallery(
  opts: { q?: string; domain?: DomainId | null; sort?: GallerySort; limit?: number; minMatch?: number } = {},
): Promise<GalleryItem[]> {
  const { q = "", domain = null, sort = "popular", limit = 60, minMatch = 0.5 } = opts;
  let links: ShareLink[] = [];
  try {
    links = publicLinks().filter((l) => l.resourceType === "lesson");
  } catch {
    return [];
  }
  // One card per lesson: the oldest public link is its canonical address.
  const byLesson = new Map<string, ShareLink & { totalViews: number }>();
  for (const l of links.sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const seen = byLesson.get(l.resourceId);
    if (seen) seen.totalViews += l.views;
    else byLesson.set(l.resourceId, { ...l, totalViews: l.views });
  }
  const remixes = remixCounts();
  const ts = terms(q);
  const scored: { item: GalleryItem; score: number }[] = [];
  for (const [lessonId, link] of byLesson) {
    const c = await card(lessonId);
    if (!c) continue;
    if (domain && c.domain !== domain) continue;
    const score = relevance(c, ts);
    if (ts.length && score < minMatch) continue;
    const { text: _text, ...rest } = c;
    scored.push({
      score,
      item: { ...rest, token: link.token, views: link.totalViews, remixes: remixes.get(lessonId) ?? 0, createdAt: link.createdAt },
    });
  }
  const popularity = (i: GalleryItem) => i.views + 3 * i.remixes + (i.hasVideo ? 2 : 0);
  scored.sort(
    (a, b) =>
      (ts.length ? b.score - a.score : 0) ||
      (sort === "new" ? b.item.createdAt.localeCompare(a.item.createdAt) : popularity(b.item) - popularity(a.item)) ||
      b.item.createdAt.localeCompare(a.item.createdAt),
  );
  return scored.slice(0, limit).map((s) => s.item);
}

/** Domains that have at least one public lesson, for the filter tabs. */
export async function galleryDomains(): Promise<{ id: DomainId; name: string; count: number }[]> {
  const counts = new Map<DomainId, number>();
  for (const i of await listGallery({ limit: 10_000 })) counts.set(i.domain, (counts.get(i.domain) ?? 0) + 1);
  return [...counts].map(([id, count]) => ({ id, name: DOMAINS[id].name, count })).sort((a, b) => b.count - a.count);
}

/** Record that `lessonId` was remixed from `sourceLessonId` through `link`. */
export function recordRemix(lessonId: string, sourceLessonId: string, link: ShareLink, ownerId: string) {
  getDb()
    .prepare("INSERT OR IGNORE INTO remixes (lesson_id, source_lesson_id, source_link_id, owner_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(lessonId, sourceLessonId, link.id, ownerId, now());
}
