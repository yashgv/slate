/**
 * Product analytics, provider-neutral and privacy-first.
 *
 * Events go to DATA_DIR/analytics/<day>.jsonl (and one log line each), so the
 * single-host deployment needs no extra service; swap `sink` to forward them
 * elsewhere. What is recorded is deliberately thin:
 *   - only event names from EVENTS, with only the properties listed for each,
 *     and only numbers, booleans or short enum-like strings;
 *   - never a problem, an answer, working, a lesson or a share token;
 *   - the learner as a salted hash of their anonymous id, never the id;
 *   - nothing at all when ANALYTICS=off or the learner opted out (cookie
 *     slate_analytics=off, set from the privacy page).
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { log } from "./log";
import { DATA_DIR } from "./store";

/** Allowed events and, for each, the properties it may carry. */
export const EVENTS = {
  demo_started: [],
  demo_checked: ["status"],
  trace_submitted: ["hasWorking", "lines"],
  diagnosis_delivered: ["status", "objective", "category", "ms", "verified", "unverified", "misconception"],
  interactive_shown: ["scene", "ms"],
  explanation_mode: ["depth"],
  practice_attempted: ["objective", "correct", "hints", "misconception"],
  hint_used: ["objective", "n"],
  feedback_given: ["helped", "diagnosisRight"],
  trace_shared: ["mode"],
  share_opened: ["source"],
  share_challenge_attempted: ["correct"],
  lesson_from_trace: ["objective"],
  skill_revisited: ["objective", "status"],
  interpret_requested: ["ok"],
  gallery_searched: ["results"],
  gallery_remixed: [],
  gallery_reused: [],
  // Classroom: enough to see whether teachers come back; never what anyone wrote.
  warmup_started: ["skill", "source"],
  warmup_revealed: ["students"],
  warmup_finished: ["students", "correctBefore", "correctAfter"],
  class_demo: ["step"],
} as const;

export type EventName = keyof typeof EVENTS;

const SALT = process.env.ANALYTICS_SALT || "slate-analytics";
const DIR = path.join(DATA_DIR, "analytics");

export function analyticsEnabled(optOut?: string | null) {
  return (process.env.ANALYTICS ?? "on") !== "off" && optOut !== "off";
}

/** Keep only allowlisted, non-identifying values. */
export function clean(event: EventName, props: Record<string, unknown> = {}): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const key of EVENTS[event] as readonly string[]) {
    const v = props[key];
    if (typeof v === "number" && Number.isFinite(v)) out[key] = Math.round(v * 100) / 100;
    else if (typeof v === "boolean") out[key] = v;
    else if (typeof v === "string" && /^[a-z0-9-]{1,40}$/.test(v)) out[key] = v;
  }
  return out;
}

export const learner = (owner: string) => createHash("sha256").update(SALT + ":" + owner).digest("hex").slice(0, 16);

export async function track(event: EventName, owner: string | null, props: Record<string, unknown> = {}, optOut?: string | null) {
  if (!analyticsEnabled(optOut) || !(event in EVENTS)) return;
  const line = { t: new Date().toISOString(), event, who: owner ? learner(owner) : null, props: clean(event, props) };
  try {
    await fs.mkdir(DIR, { recursive: true });
    await fs.appendFile(path.join(DIR, line.t.slice(0, 10) + ".jsonl"), JSON.stringify(line) + "\n", "utf8");
  } catch (e: any) {
    log.warn("analytics.write_failed", { error: e?.message });
  }
}

type Line = { t: string; event: EventName; who: string | null; props: Record<string, string | number | boolean> };

/**
 * The numbers that matter, over the last `days`:
 *   firstValue   share of learners who submitted a problem and got a usable diagnosis
 *   northStar    share of learners who tried a related problem after an explanation and solved it
 * plus speed (median and p95 time to diagnosis) and the loop's funnel.
 */
export async function summary(days = 30) {
  const lines: Line[] = [];
  const names = (await fs.readdir(DIR).catch(() => [] as string[])).filter((n) => n.endsWith(".jsonl")).sort().slice(-days);
  for (const n of names) {
    for (const raw of (await fs.readFile(path.join(DIR, n), "utf8")).split("\n")) {
      try {
        if (raw) lines.push(JSON.parse(raw));
      } catch {
        /* skip a torn line */
      }
    }
  }
  const who = (e: EventName, f: (l: Line) => boolean = () => true) => new Set(lines.filter((l) => l.event === e && l.who && f(l)).map((l) => l.who!));
  const submitted = who("trace_submitted");
  const useful = who("diagnosis_delivered", (l) => ["correct", "error", "incomplete", "no-attempt"].includes(String(l.props.status)));
  const practised = who("practice_attempted");
  const solved = who("practice_attempted", (l) => l.props.correct === true);
  const ms = lines.filter((l) => l.event === "diagnosis_delivered" && typeof l.props.ms === "number").map((l) => l.props.ms as number).sort((a, b) => a - b);
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
  const q = (p: number) => (ms.length ? ms[Math.min(ms.length - 1, Math.floor(p * ms.length))] : null);
  // Teachers who ran three or more warm-ups in the last seven days: the pilot's test of a daily habit.
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const runs = new Map<string, number>();
  for (const l of lines) if (l.event === "warmup_finished" && l.who && l.t >= weekAgo) runs.set(l.who, (runs.get(l.who) ?? 0) + 1);
  return {
    days: names.length,
    events: lines.length,
    learners: new Set(lines.map((l) => l.who).filter(Boolean)).size,
    funnel: {
      demo: who("demo_started").size,
      submitted: submitted.size,
      usefulDiagnosis: useful.size,
      practised: practised.size,
      solvedIndependently: solved.size,
      shared: who("trace_shared").size,
      shareOpens: lines.filter((l) => l.event === "share_opened").length,
    },
    classroom: {
      teachers: who("warmup_finished").size,
      warmups: lines.filter((l) => l.event === "warmup_finished").length,
      teachersThisWeek: runs.size,
      teachersThreePlusThisWeek: [...runs.values()].filter((n) => n >= 3).length,
    },
    firstValuePct: pct([...submitted].filter((w) => useful.has(w)).length, submitted.size),
    northStarPct: pct(solved.size, practised.size),
    diagnosisMs: { median: q(0.5), p95: q(0.95), n: ms.length },
    feedback: {
      helped: lines.filter((l) => l.event === "feedback_given" && l.props.helped === "yes").length,
      notYet: lines.filter((l) => l.event === "feedback_given" && l.props.helped !== "yes").length,
      diagnosisWrong: lines.filter((l) => l.event === "feedback_given" && l.props.diagnosisRight === "no").length,
    },
  };
}
