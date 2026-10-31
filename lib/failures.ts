/**
 * What kind of failure is this, and can it be fixed without a model?
 *
 * Every renderer error the pipeline sees is classified first. The class
 * decides what happens next:
 *   - transient infrastructure (renderer down or busy, provider outage):
 *     retry with backoff, never a model repair;
 *   - too heavy / timed out: shorten the scene deterministically
 *     (motionkit's `time_scale`) before asking a model to slim it;
 *   - everything else (crashes, LaTeX, syntax, sandbox): one targeted model
 *     repair of that scene only, within the per-scene budget.
 */

export const FAILURE_KINDS = [
  "too_heavy", "timeout", "sandbox", "syntax", "latex", "runtime", "missing_output",
  "assembly", "renderer_unavailable", "unknown",
] as const;
export type FailureKind = (typeof FAILURE_KINDS)[number];

/** Failures that say nothing about the code: retrying later is the fix. */
export const TRANSIENT: ReadonlySet<FailureKind> = new Set(["renderer_unavailable"]);

export function classifyFailure(error: string): FailureKind {
  const e = error || "";
  if (/TOO HEAVY TO RENDER/.test(e)) return "too_heavy";
  if (/took longer than \d+s|exceeded the overall time budget/.test(e)) return "timeout";
  if (/Cannot reach the renderer|ECONNREFUSED|ECONNRESET|fetch failed|queue is full|no longer knows this job|Renderer job lookup failed: HTTP 5|HTTP 50[234]/.test(e)) {
    return "renderer_unavailable";
  }
  if (/rejected by the sandbox|is not allowed|needs external assets/.test(e)) return "sandbox";
  if (/\b(SyntaxError|IndentationError|TabError)\b|syntax error on line/.test(e)) return "syntax";
  if (/LaTeX|latex error|dvisvgm|Undefined control sequence|Missing \$ inserted|\.tex\b/i.test(e)) return "latex";
  if (/MISSING OUTPUT|produced no video file/.test(e)) return "missing_output";
  if (/ffmpeg could not join/.test(e)) return "assembly";
  if (/Traceback|\b[A-Z]\w*(Error|Exception)\b/.test(e)) return "runtime";
  return "unknown";
}

/** The smallest share of its own length a scene may be squeezed to: past this it reads as rushed. */
const MIN_SCALE = 0.5;

/**
 * Shrink a too-heavy scene's timing by setting `time_scale` on its class:
 * motionkit multiplies every run_time and wait by it, so the render cost
 * (frames x per-frame work) falls in proportion. The renderer's verdict says
 * how long the scene may be ("at most 14s") and how long it is ("48s of"),
 * which gives the factor; a real timeout gets a fixed 0.6.
 *
 * Returns null when the cut needed is deeper than MIN_SCALE (a model must
 * restructure the scene) or the scene was already scaled once.
 */
export function scaleHeavyScene(block: string, error: string): { code: string; scale: number } | null {
  const cls = block.match(/^(class\s+\w+\s*\([^)]*\)\s*:[^\n]*\n)/m);
  if (!cls) return null;
  if (/^\s+time_scale\s*=/m.test(block)) return null;

  let scale: number;
  const fits = Number(error.match(/at most (\d+)s of animation/)?.[1]);
  const has = Number(error.match(/(\d+(?:\.\d+)?)s of (?:3D )?animation is predicted/)?.[1]);
  if (Number.isFinite(fits) && Number.isFinite(has) && has > 0) {
    // Aim a little under the limit: the prediction runs 10-30% high, but not always.
    scale = Math.floor((fits / has) * 0.9 * 100) / 100;
  } else if (/took longer than/.test(error)) {
    scale = 0.6;
  } else {
    return null;
  }
  if (!(scale >= MIN_SCALE) || scale >= 1) return null;

  const indent = block.match(/\n([ \t]+)\S/)?.[1] ?? "    ";
  const code = block.replace(cls[1], cls[1] + indent + "time_scale = " + scale.toFixed(2) + "  # set by the pipeline: the scene was too heavy to render in time\n");
  return { code, scale };
}
