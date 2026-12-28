/**
 * Classes and warm-ups in SQLite.
 *
 * What is kept about students is deliberately little: a nickname and their
 * answers, for KEEP_DAYS, then only the class's counts. A student is known by
 * a hash that is different in every warm-up (studentKey), so their work cannot
 * be joined up over time, by Slate or by the teacher.
 */
import { createHash, randomBytes, randomInt } from "node:crypto";
import { z } from "zod";
import { getDb, now, tx } from "@/lib/db";
import { diagnose } from "@/lib/trace/engine";
import { isSkill, SKILL_IDS, type SkillId } from "@/lib/trace/problems";
import {
  answered, checkProblem, closeup, NEXT_PHASE, outcomeOf, pickProblem, recurring, suggestNext, summarise,
  type BoardState, type Closeup, type Outcome, type Past, type Phase, type Suggestion, type Summary,
} from "./model";

/** Nicknames and answers are deleted this long after a warm-up. */
export const KEEP_DAYS = 30;
/** A warm-up nobody finished stops accepting students after this long. */
const OPEN_HOURS = 12;
export const MAX_STUDENTS = 200;
const MAX_CLASSES = 60;
export const MAX_ATTEMPT = 600;

export class ClassError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
const missing = (what: string) => new ClassError(what + " not found.", 404);

const Skill = z.enum(SKILL_IDS);
export const ClassInput = z.object({ name: z.string().trim().min(1, "Give the class a name.").max(60), skill: Skill.default("linear-equation") });
export const WarmupInput = z.object({ classId: z.string().max(40), problem: z.string().trim().min(1, "Choose a problem.").max(200), mistake: z.string().max(60).nullish() });
export const JoinInput = z.object({ nickname: z.string().trim().min(1, "Choose a nickname.").max(24, "Keep the nickname under 24 letters.") });
export const AnswerInput = z.object({ round: z.union([z.literal(1), z.literal(2)]), attempt: z.string().max(MAX_ATTEMPT, "That's too long for one answer.") });

export type ClassRow = { id: string; name: string; skill: SkillId; createdAt: string };
export type Warmup = {
  id: string; classId: string; code: string | null; problem: string; retryProblem: string; skill: SkillId; phase: Phase;
  summary: Summary | null; createdAt: string; finishedAt: string | null;
};
export type Student = { key: string; nickname: string; first: Answer | null; second: Answer | null };
type Answer = { attempt: string; outcome: Outcome };

type Row = Record<string, unknown>;
const marks = (xs: unknown[]) => xs.map(() => "?").join(", ");
const toClass = (r: Row): ClassRow => ({ id: String(r.id), name: String(r.name), skill: isSkill(r.skill) ? r.skill : "linear-equation", createdAt: String(r.created_at) });
const toWarmup = (r: Row): Warmup => ({
  id: String(r.id), classId: String(r.class_id), code: r.join_code ? String(r.join_code) : null, problem: String(r.problem), retryProblem: String(r.retry_problem),
  skill: isSkill(r.skill) ? r.skill : "linear-equation", phase: r.phase as Phase, summary: r.summary ? JSON.parse(String(r.summary)) : null,
  createdAt: String(r.created_at), finishedAt: r.finished_at ? String(r.finished_at) : null,
});

export const studentKey = (owner: string, warmupId: string) => createHash("sha256").update("slate-student:" + warmupId + ":" + owner).digest("base64url").slice(0, 27);
const seedOf = (s: string) => createHash("sha256").update(s).digest().readUInt32BE(0) % 1_000_000;

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------

export function listClasses(owners: string[]): ClassRow[] {
  return getDb().prepare(`SELECT * FROM classes WHERE owner_id IN (${marks(owners)}) ORDER BY created_at`).all(...owners).map(toClass);
}

export function getClass(id: string, owners: string[]): ClassRow {
  const r = getDb().prepare(`SELECT * FROM classes WHERE id = ? AND owner_id IN (${marks(owners)})`).get(id, ...owners);
  if (!r) throw missing("Class");
  return toClass(r);
}

export function createClass(owner: string, owners: string[], input: unknown): ClassRow {
  const v = ClassInput.parse(input);
  if (listClasses(owners).length >= MAX_CLASSES) throw new ClassError("That's the most classes one account can have. Delete one first.", 409);
  const id = "cl_" + randomBytes(9).toString("base64url");
  getDb().prepare("INSERT INTO classes (id, owner_id, name, skill, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, owner, v.name, v.skill, now(), now());
  return getClass(id, owners);
}

export function updateClass(id: string, owners: string[], input: unknown): ClassRow {
  const cur = getClass(id, owners);
  const v = z.object({ name: ClassInput.shape.name.optional(), skill: Skill.optional() }).parse(input);
  getDb().prepare("UPDATE classes SET name = ?, skill = ?, updated_at = ? WHERE id = ?").run(v.name ?? cur.name, v.skill ?? cur.skill, now(), id);
  return getClass(id, owners);
}

export function deleteClass(id: string, owners: string[]) {
  getClass(id, owners);
  getDb().prepare("DELETE FROM classes WHERE id = ?").run(id);
}

// ---------------------------------------------------------------------------
// Warm-ups, for the teacher
// ---------------------------------------------------------------------------

/** No 0/O, 1/I/L: read off a projector from the back of a room. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);

export function getWarmup(id: string, owners: string[]): Warmup {
  const r = getDb().prepare(`SELECT w.* FROM warmups w JOIN classes c ON c.id = w.class_id WHERE w.id = ? AND c.owner_id IN (${marks(owners)})`).get(id, ...owners);
  if (!r) throw missing("Warm-up");
  return toWarmup(r);
}

export function createWarmup(owners: string[], input: unknown): Warmup {
  const v = WarmupInput.parse(input);
  const cls = getClass(v.classId, owners);
  const check = checkProblem(v.problem);
  if (!check.ok) throw new ClassError(check.reason.replace(/\$/g, ""), 400);
  purge();
  const id = "w_" + randomBytes(9).toString("base64url");
  const retry = pickProblem(check.skill, seedOf(id), { mistake: v.mistake ?? undefined, avoid: [v.problem] });
  // One live warm-up per class: starting another ends the last.
  for (const w of listWarmups(cls.id).filter((x) => x.phase !== "done")) finish(w);
  for (let tries = 0; ; tries++) {
    try {
      getDb()
        .prepare("INSERT INTO warmups (id, class_id, join_code, problem, retry_problem, skill, phase, created_at) VALUES (?, ?, ?, ?, ?, ?, 'answer', ?)")
        .run(id, cls.id, newCode(), v.problem, retry, check.skill, now());
      return getWarmup(id, owners);
    } catch (e) {
      if (tries >= 5 || !/UNIQUE/i.test(String((e as Error).message))) throw e;
    }
  }
}

export function listWarmups(classId: string, limit = 60): Warmup[] {
  return getDb().prepare("SELECT * FROM warmups WHERE class_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?").all(classId, limit).map(toWarmup);
}

export function studentsOf(warmupId: string): Student[] {
  const d = getDb();
  const answers = new Map<string, Answer>();
  for (const a of d.prepare("SELECT * FROM warmup_answers WHERE warmup_id = ?").all(warmupId)) {
    answers.set(a.student_key + ":" + a.round, { attempt: String(a.attempt), outcome: JSON.parse(String(a.outcome)) });
  }
  return d.prepare("SELECT * FROM warmup_students WHERE warmup_id = ? ORDER BY joined_at, rowid").all(warmupId).map((s) => ({
    key: String(s.student_key), nickname: String(s.nickname), first: answers.get(s.student_key + ":1") ?? null, second: answers.get(s.student_key + ":2") ?? null,
  }));
}

const summaryOf = (students: Student[]) => summarise(students.map((s) => ({ first: s.first?.outcome ?? null, second: s.second?.outcome ?? null })));

/** End a warm-up: keep its counts, free its code. */
function finish(w: Warmup) {
  getDb().prepare("UPDATE warmups SET phase = 'done', join_code = NULL, summary = ?, finished_at = ? WHERE id = ? AND phase <> 'done'")
    .run(JSON.stringify(summaryOf(studentsOf(w.id))), now(), w.id);
}

/**
 * Move to the next phase. `from` is the phase the teacher was looking at, so a
 * double click (or two open boards) cannot skip one. "finish" ends it from anywhere.
 */
export function advance(id: string, owners: string[], from: Phase, to: "next" | "finish"): Warmup {
  const w = getWarmup(id, owners);
  if (w.phase !== from || w.phase === "done") return w;
  const next = to === "finish" ? "done" : NEXT_PHASE[w.phase]!;
  if (next === "done") finish(w);
  else getDb().prepare("UPDATE warmups SET phase = ? WHERE id = ? AND phase = ?").run(next, id, from);
  return getWarmup(id, owners);
}

export function deleteWarmup(id: string, owners: string[]) {
  getWarmup(id, owners);
  getDb().prepare("DELETE FROM warmups WHERE id = ?").run(id);
}

export function pastOf(classId: string): Past[] {
  return listWarmups(classId, 20).flatMap((w) => (w.phase === "done" && w.summary && answered(w.summary.first) ? [{ problem: w.problem, retryProblem: w.retryProblem, skill: w.skill, summary: w.summary }] : []));
}

/** The next warm-up. `swap` asks for a different problem for the same reason. */
export function suggestionFor(cls: ClassRow, swap = 0): Suggestion {
  const past = pastOf(cls.id);
  return suggestNext(cls.skill, past, seedOf(cls.id + ":" + listWarmups(cls.id).length) + swap * 613);
}

export function classHome(cls: ClassRow, swap = 0) {
  const warmups = listWarmups(cls.id);
  return {
    class: cls, suggestion: suggestionFor(cls, swap), recurring: recurring(pastOf(cls.id)),
    live: warmups.find((w) => w.phase !== "done" && !stale(w)) ?? null,
    history: warmups.filter((w) => w.phase === "done").map((w) => ({ id: w.id, problem: w.problem, skill: w.skill, createdAt: w.createdAt, summary: w.summary })),
  };
}
export type ClassHome = ReturnType<typeof classHome>;

const headline = (problem: string) => diagnose({ problem, attempt: "", confusing: "", note: "" }, { seed: 1 }).headline;

/** Everything the board shows. Counts and maths only: it is projected to the whole room. */
export function boardOf(w: Warmup, owners: string[]): BoardState {
  const students = studentsOf(w.id);
  const s = w.summary ?? summaryOf(students);
  const revealed = w.phase !== "answer";
  const retrying = w.phase === "retry" || w.phase === "done";
  const closeups: Record<string, Closeup> = {};
  if (revealed) {
    for (const g of s.first) {
      // The most common version of the mistake that may be shown; after the answers are deleted, none.
      const group = students.filter((x) => x.first?.outcome.key === g.key);
      const pick = group.find((x) => x.first!.outcome.latex === g.examples[0]?.latex) ?? group[0];
      if (pick && g.kind !== "review" && g.kind !== "unsure") closeups[g.key] = closeup(w.problem, pick.first!.attempt);
    }
  }
  return {
    phase: w.phase, problem: w.problem, latex: headline(w.problem), retryProblem: w.retryProblem, retryLatex: headline(w.retryProblem), code: w.code,
    joined: w.summary?.students ?? students.length, answered: answered(retrying ? s.second : s.first),
    first: revealed ? s.first : null, second: retrying ? s.second : null, changes: w.phase === "done" ? s.changes : [], closeups,
    next: w.phase === "done" ? suggestionFor(getClass(w.classId, owners)) : null,
  };
}

/** The teacher's private view: who might need a word. Empty once the answers are deleted. */
export function reportOf(w: Warmup, owners: string[]) {
  return {
    warmup: { ...w, summary: w.summary ?? summaryOf(studentsOf(w.id)) }, className: getClass(w.classId, owners).name, latex: headline(w.problem), retryLatex: headline(w.retryProblem),
    students: studentsOf(w.id).map(({ key: _k, ...s }) => s), keepDays: KEEP_DAYS,
  };
}
export type Report = ReturnType<typeof reportOf>;

// ---------------------------------------------------------------------------
// Warm-ups, for a student
// ---------------------------------------------------------------------------

const stale = (w: Warmup) => Date.now() - Date.parse(w.createdAt) > OPEN_HOURS * 3_600_000;

/** A live warm-up by its code, or by id once joined (the code is cleared at the end). */
export function byCode(code: string): Warmup | null {
  const r = getDb().prepare("SELECT * FROM warmups WHERE join_code = ?").get(cleanCode(code));
  const w = r ? toWarmup(r) : null;
  return w && !stale(w) ? w : null;
}

export function byIdForStudent(id: string, owner: string): Warmup | null {
  const r = getDb().prepare("SELECT w.* FROM warmups w JOIN warmup_students s ON s.warmup_id = w.id WHERE w.id = ? AND s.student_key = ?").get(id, studentKey(owner, id));
  return r ? toWarmup(r) : null;
}

export function join(w: Warmup, owner: string, input: unknown) {
  const { nickname } = JoinInput.parse(input);
  if (w.phase === "done") throw new ClassError("This warm-up has finished.", 409);
  const key = studentKey(owner, w.id);
  tx((d) => {
    const known = d.prepare("SELECT 1 FROM warmup_students WHERE warmup_id = ? AND student_key = ?").get(w.id, key);
    if (!known && Number(d.prepare("SELECT COUNT(*) AS n FROM warmup_students WHERE warmup_id = ?").get(w.id)!.n) >= MAX_STUDENTS) throw new ClassError("This warm-up is full.", 409);
    d.prepare("INSERT INTO warmup_students (warmup_id, student_key, nickname, joined_at) VALUES (?, ?, ?, ?) ON CONFLICT (warmup_id, student_key) DO UPDATE SET nickname = excluded.nickname")
      .run(w.id, key, nickname.replace(/\s+/g, " "), now());
  });
}

const OPEN_ROUND: Record<Phase, 1 | 2 | null> = { answer: 1, reveal: null, retry: 2, done: null };

export function answer(w: Warmup, owner: string, input: unknown) {
  const v = AnswerInput.parse(input);
  if (OPEN_ROUND[w.phase] !== v.round) throw new ClassError("Your teacher has moved on, so this round is closed.", 409);
  const key = studentKey(owner, w.id);
  const s = studentsOf(w.id).find((x) => x.key === key);
  if (!s) throw new ClassError("Join with a nickname first.", 409);
  // The retry is answered once: its result is shown straight away.
  if (v.round === 2 && s.second) throw new ClassError("You've already answered this one.", 409);
  const outcome = outcomeOf(v.round === 1 ? w.problem : w.retryProblem, v.attempt);
  getDb()
    .prepare("INSERT INTO warmup_answers (warmup_id, student_key, round, attempt, outcome, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (warmup_id, student_key, round) DO UPDATE SET attempt = excluded.attempt, outcome = excluded.outcome, updated_at = excluded.updated_at")
    .run(w.id, key, v.round, v.attempt, JSON.stringify(outcome), now());
}

type MyResult = Closeup & { kind: Outcome["kind"]; attempt: string };
export type StudentView = {
  id: string;
  phase: Phase;
  nickname: string | null;
  round: 1 | 2 | null;
  /** The problem to answer now, or the one being discussed. */
  problem: string;
  latex: string;
  /** What this student sent for that problem. */
  sent: string | null;
  /** Their own result: after the reveal for the first round, at once for the retry. */
  result: MyResult | null;
};

export function studentView(w: Warmup, owner: string): StudentView {
  const key = studentKey(owner, w.id);
  const s = studentsOf(w.id).find((x) => x.key === key) ?? null;
  const second = w.phase === "retry" || w.phase === "done";
  const problem = second ? w.retryProblem : w.problem;
  const mine = second ? s?.second ?? null : s?.first ?? null;
  const show = mine && w.phase !== "answer";
  return {
    id: w.id, phase: w.phase, nickname: s?.nickname ?? null, round: OPEN_ROUND[w.phase], problem, latex: headline(problem), sent: mine?.attempt ?? null,
    result: show ? { ...closeup(problem, mine.attempt), kind: mine.outcome.kind, attempt: mine.attempt } : null,
  };
}

// ---------------------------------------------------------------------------
// Keeping and deleting
// ---------------------------------------------------------------------------

/** Delete nicknames and answers past KEEP_DAYS, keeping each class's counts. Run whenever a warm-up starts or a class is opened. */
export function purge(at = Date.now()) {
  const before = new Date(at - KEEP_DAYS * 86_400_000).toISOString();
  const old = getDb().prepare("SELECT DISTINCT w.* FROM warmups w JOIN warmup_students s ON s.warmup_id = w.id WHERE w.created_at < ?").all(before).map(toWarmup);
  for (const w of old) {
    if (w.phase !== "done") finish(w);
    getDb().prepare("DELETE FROM warmup_students WHERE warmup_id = ?").run(w.id);
  }
  return old.length;
}

/** For "delete everything": a teacher's classes, and this browser's own answers in anyone's warm-ups. */
export function deleteAllClassData(owners: string[]) {
  const d = getDb();
  d.prepare(`DELETE FROM classes WHERE owner_id IN (${marks(owners)})`).run(...owners);
  for (const { warmup_id } of d.prepare("SELECT DISTINCT warmup_id FROM warmup_students").all()) {
    for (const o of owners) d.prepare("DELETE FROM warmup_students WHERE warmup_id = ? AND student_key = ?").run(warmup_id, studentKey(o, String(warmup_id)));
  }
}

export function exportClassData(owners: string[]) {
  return listClasses(owners).map((c) => ({ ...c, warmups: listWarmups(c.id, 10_000).map((w) => ({ ...w, code: undefined, students: studentsOf(w.id).map(({ key: _k, ...s }) => s) })) }));
}

