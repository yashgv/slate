/**
 * Review a finished render. Two signals per scene:
 *  - motionkit's layout audit (exact: clipped text, overlaps, caption collisions)
 *  - a vision model reading the scene's contact sheet against the storyboard
 * The audit alone is enough to flag a scene; the critic adds what geometry
 * cannot see (illegible, empty, off-story). If no vision model answers, the
 * review degrades to the audit instead of failing.
 */
import type { z } from "zod";
import { chat, extractJson, type Part } from "./openrouter";
import { planChain } from "./models";
import { reviewSceneText, reviewSystemPrompt } from "./prompts";
import { fetchJob, fetchJobImage } from "./renderer";
import { log } from "./log";
import { CriticReply, REVIEW_JSON_SCHEMA, type Plan, type ReviewResult, type SceneReview } from "./schema";

/**
 * Critic thresholds for the polish pass. Models are inconsistent about the
 * fix flag (a 5/10 with fix=false is common), so a low score with concrete
 * issues is enough on its own; fix=true counts up to a slightly higher score.
 */
const FIX_AT_OR_BELOW = 6;
const FLAGGED_AT_OR_BELOW = 7;

class ReviewNotReady extends Error {}

export async function reviewJob(jobId: string, plan: Plan, only?: string[], signal?: AbortSignal): Promise<ReviewResult> {
  const job = await fetchJob(jobId);
  if (job.status !== "done") throw new ReviewNotReady("That render has not finished.");

  const audit = job.audit ?? {};
  const wanted = (name: string) => !only || only.includes(name);
  const names = Object.keys(audit).filter(wanted);
  const planScene = (name: string) => plan.scenes.find((s) => "Scene" + s.id === name);

  // ---- vision critic ------------------------------------------------------
  const critic = new Map<string, z.infer<typeof CriticReply>["scenes"][number]>();
  let model: string | null = null;

  const sheets = (job.sheets ?? []).filter((s) => wanted(s.scene));
  const images = await Promise.allSettled(sheets.map((s) => fetchJobImage(jobId, s.file)));
  const parts: Part[] = [];
  sheets.forEach((s, i) => {
    const img = images[i];
    if (img.status !== "fulfilled") return;
    parts.push({ type: "text", text: reviewSceneText(s.scene, planScene(s.scene)) });
    parts.push({ type: "image_url", image_url: { url: img.value } });
  });

  if (parts.length) {
    parts.push({ type: "text", text: "Review every scene above and return the JSON." });
    try {
      const result = await chat({ purpose: "review",
        messages: [
          { role: "system", content: reviewSystemPrompt() },
          { role: "user", content: parts },
        ],
        models: planChain(),
        jsonSchema: { name: "scene_review", schema: REVIEW_JSON_SCHEMA },
        temperature: 0.2,
        maxTokens: 3000,
        reasoning: false,
        timeoutMs: 60_000,
        budgetMs: 90_000,
        signal,
        // The local Ollama context is too small for a stack of images.
        skipOllama: true,
        accept: (text) => {
          try {
            return CriticReply.parse(extractJson(text)).scenes.length ? null : "no scenes in review";
          } catch {
            return "review is not valid JSON";
          }
        },
      });
      for (const s of CriticReply.parse(extractJson(result.text)).scenes) {
        // Tolerate "scene 2", "2" or "Scene2".
        const id = s.scene.match(/\d+/)?.[0];
        if (id) critic.set("Scene" + id, s);
      }
      model = result.model;
    } catch (e: any) {
      log.warn("review.critic_unavailable", { error: e?.message });
    }
  }

  // ---- merge ----------------------------------------------------------------
  const scenes: SceneReview[] = names.map((name) => {
    const found = (audit[name] ?? []).map((a) => a.message);
    const c = critic.get(name);
    const criticFix = Boolean(
      c && c.issues.length && (c.score <= FIX_AT_OR_BELOW || (c.fix && c.score <= FLAGGED_AT_OR_BELOW)),
    );
    const issues = [...found, ...(criticFix ? c!.issues : [])];
    return {
      scene: name,
      score: c ? Math.round(c.score) : null,
      issues,
      auditCount: found.length,
      fix: issues.length > 0,
    };
  });

  return { scenes, model };
}
