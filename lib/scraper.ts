/**
 * Domain knowledge for grounding storyboards: equations, terminology and
 * references fetched before planning.
 *
 *   1. Jina search  https://s.jina.ai/{query}  (JINA_API_KEY raises its limits;
 *      free keys at https://jina.ai, and without one it may refuse)
 *   2. Wikipedia    search + page summaries from the free REST API, no key,
 *      when Jina returns nothing
 *
 * Always fails gracefully: no grounding is better than a blocked pipeline.
 */

const JINA_SEARCH = "https://s.jina.ai/";
const TIMEOUT_MS = 7_000;
const MAX_CHARS = 5_000;

export type ScrapeResult = {
  content: string;
  query: string;
  sourceCount: number;
};

/**
 * Search for domain knowledge about a topic using Jina Reader.
 * Returns clean markdown from top search results, capped to MAX_CHARS.
 * Always fails gracefully to avoid blocking the pipeline.
 */
export async function searchDomainKnowledge(query: string): Promise<ScrapeResult> {
  const fromJina = await searchJina(query);
  if (fromJina.content) return fromJina;
  return searchWikipedia(query);
}

async function searchJina(query: string): Promise<ScrapeResult> {
  const trimmed = query.trim();
  const empty: ScrapeResult = { content: "", query: trimmed, sourceCount: 0 };
  if (!trimmed) return empty;

  try {
    const url = JINA_SEARCH + encodeURIComponent(trimmed);
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "X-Return-Format": "markdown",
        ...(process.env.JINA_API_KEY ? { Authorization: "Bearer " + process.env.JINA_API_KEY } : {}),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!res.ok) {
      return empty;
    }

    const text = await res.text();
    let content = "";
    let sourceCount = 0;

    try {
      const json = JSON.parse(text);
      if (Array.isArray(json.data)) {
        const snippets: string[] = [];
        for (const item of json.data.slice(0, 4)) {
          const body = (item.content || item.description || "").trim().slice(0, 1200);
          if (body) {
            const heading = item.title ? `### ${item.title}\n` : "";
            snippets.push(`${heading}${body}`);
            sourceCount++;
          }
        }
        content = snippets.join("\n\n---\n\n");
      }
    } catch {
      // Direct markdown fallback
      content = text.trim();
      sourceCount = content ? 1 : 0;
    }

    if (content.length > MAX_CHARS) {
      content = content.slice(0, MAX_CHARS) + "\n\n[...truncated]";
    }

    return { content: content.trim(), query: trimmed, sourceCount };
  } catch {
    return empty;
  }
}

const WIKI = process.env.WIKI_BASE_URL || "https://en.wikipedia.org";
// Wikimedia asks API clients to identify themselves.
const WIKI_HEADERS = { "User-Agent": process.env.WIKI_USER_AGENT || "Slate/1.0 (visual explanations; server-side grounding)", Accept: "application/json" };

/** Wikipedia: the best-matching articles' lead summaries (free, no key). */
export async function searchWikipedia(query: string): Promise<ScrapeResult> {
  const trimmed = query.trim();
  const empty: ScrapeResult = { content: "", query: trimmed, sourceCount: 0 };
  if (!trimmed) return empty;
  try {
    const search = await fetch(WIKI + "/w/rest.php/v1/search/page?limit=3&q=" + encodeURIComponent(trimmed.slice(0, 100)), {
      headers: WIKI_HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!search.ok) return empty;
    const pages: { key: string; title: string }[] = ((await search.json()) as any).pages ?? [];
    const summaries = await Promise.all(
      pages.slice(0, 3).map(async (p) => {
        try {
          const r = await fetch(WIKI + "/api/rest_v1/page/summary/" + encodeURIComponent(p.key), { headers: WIKI_HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
          if (!r.ok) return null;
          const j: any = await r.json();
          if (j.type === "disambiguation" || !j.extract) return null;
          return `### ${j.title} (Wikipedia)\n${String(j.extract).slice(0, 1500)}`;
        } catch {
          return null;
        }
      }),
    );
    const found = summaries.filter((x): x is string => Boolean(x));
    const content = found.join("\n\n---\n\n").slice(0, MAX_CHARS);
    return { content, query: trimmed, sourceCount: found.length };
  } catch {
    return empty;
  }
}

/**
 * Extract a concise search query from the user's prompt by stripping
 * directives and meta-language.
 */
export function extractSearchQuery(prompt: string): string {
  let q = prompt
    .replace(
      /\b(make|create|generate|build|show|explain|animate|visualize|video|animation|manim|3blue1brown|render|storyboard|scene|explainer|please|want|need|can you)\b/gi,
      " ",
    )
    .replace(/[—–\-:;,!?.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (q.length < 4) q = prompt.trim();
  if (q.length > 100) q = q.slice(0, 100);

  return q;
}
