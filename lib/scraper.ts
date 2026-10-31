/**
 * Domain-knowledge scraper using Jina Reader API.
 *
 * Free search endpoint (no API key needed, 20 RPM):
 *   https://s.jina.ai/{query}
 *
 * Grounding the prompt enhancer with factual equations, terminology, and
 * references before storyboard generation.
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
  const trimmed = query.trim();
  const empty: ScrapeResult = { content: "", query: trimmed, sourceCount: 0 };
  if (!trimmed) return empty;

  try {
    const url = JINA_SEARCH + encodeURIComponent(trimmed);
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "X-Return-Format": "markdown",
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
