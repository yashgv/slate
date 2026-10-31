/**
 * Prompt enhancer — transforms vague user input into a detailed, storyboard-ready
 * brief by combining:
 *   1. Scraped domain knowledge (via Jina Reader)
 *   2. Fast LLM narrative expansion
 *
 * Runs BEFORE the planner so the storyboard generator receives rich, concrete context.
 */

import { chat, type Message } from "./openrouter";
import { planChain } from "./models";
import { enhancerSystemPrompt, enhancerUserPrompt } from "./prompts";
import { searchDomainKnowledge, extractSearchQuery, type ScrapeResult } from "./scraper";
import type { RenderOptions } from "./schema";

export type EnhanceResult = {
  /** The enhanced, storyboard-ready prompt. */
  enhanced: string;
  /** The original raw prompt for reference. */
  original: string;
  /** Domain knowledge that was retrieved. */
  domainKnowledge: ScrapeResult;
  /** Which model produced the enhancement. */
  model: string;
};

/**
 * Detect whether a prompt is already specific enough to bypass full enhancement.
 * Prompts with >= 80 words and visual/mathematical terms are kept intact.
 */
export function isAlreadyDetailed(prompt: string): boolean {
  const words = prompt.trim().split(/\s+/).length;
  if (words < 40) return false;

  const hasVisuals =
    /\b(curve|graph|dot|arrow|equation|axes|circle|triangle|square|animate|trace|morph|transform|slide|rotate|grow|shrink|move|from.*to)\b/i.test(
      prompt,
    );
  const hasSpecifics =
    /\b(x[²³]|x\^[23]|\d+\.\d+|f\(|\\frac|\\sum|sin|cos|tan|log|sqrt|π|sigma|theta)\b/i.test(
      prompt,
    );

  return words >= 80 && (hasVisuals || hasSpecifics);
}

/**
 * Enhance a user prompt before storyboard generation.
 *
 * 1. Checks if prompt is already detailed (fast path).
 * 2. Fetches domain context via Jina search (graceful on error/timeout).
 * 3. Expands prompt with narrative structure and visual specifics via LLM.
 * 4. Falls back to original prompt on any failure.
 */
export async function enhancePrompt(
  rawPrompt: string,
  options: RenderOptions,
): Promise<EnhanceResult> {
  const original = rawPrompt.trim();

  // Fast path for rich prompts
  if (isAlreadyDetailed(original)) {
    return {
      enhanced: original,
      original,
      domainKnowledge: { content: "", query: "", sourceCount: 0 },
      model: "passthrough",
    };
  }

  // 1. Scrape domain knowledge in background
  const searchQuery = extractSearchQuery(original);
  let domainKnowledge: ScrapeResult;
  try {
    domainKnowledge = await searchDomainKnowledge(searchQuery);
  } catch {
    domainKnowledge = { content: "", query: searchQuery, sourceCount: 0 };
  }

  // 2. Expand prompt using unified LLM chat
  const messages: Message[] = [
    { role: "system", content: enhancerSystemPrompt() },
    {
      role: "user",
      content: enhancerUserPrompt({
        rawPrompt: original,
        domainKnowledge: domainKnowledge.content,
        options,
      }),
    },
  ];

  try {
    const result = await chat({
      purpose: "enhance",
      messages,
      models: planChain(),
      temperature: 0.6,
      maxTokens: 1500,
      reasoning: false,
      timeoutMs: 25_000,
      budgetMs: 35_000,
    });

    // Strip accidental fences, tags, or reasoning leaks
    let enhanced = result.text
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/^[\s\S]*?<\/think>/i, "")
      .replace(/```[a-z]*\n?/gi, "")
      .replace(/```/g, "")
      .trim();

    if (enhanced.length < 30) {
      enhanced = original;
    }

    return {
      enhanced,
      original,
      domainKnowledge,
      model: result.model,
    };
  } catch (e: any) {
    console.warn("Prompt enhancement failed, falling back to original prompt:", e?.message);
    return {
      enhanced: original,
      original,
      domainKnowledge,
      model: "fallback",
    };
  }
}
