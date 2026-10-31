/**
 * What leaves the server. A practice answer stays on the server until the
 * learner solves it or asks to see it; a shared trace carries the problem,
 * the verified explanation and the challenge, and none of the owner's own
 * working unless they chose to include it.
 */
import type { Diagnosis, Practice } from "./schema";
import type { PracticeAttempt, TraceRecord } from "./store";

export type PracticeView = Omit<Practice, "answer" | "answerLatex"> & {
  index: number;
  attempts: PracticeAttempt[];
  solved: boolean;
  /** Only once solved or revealed. */
  answerLatex: string | null;
};

export type TraceView = {
  id: string;
  createdAt: string;
  updatedAt: string;
  input: TraceRecord["input"];
  diagnosis: Omit<Diagnosis, "practice">;
  practice: PracticeView[];
  feedback: TraceRecord["feedback"];
  share: TraceRecord["share"];
  lessonId: string | null;
};

export type SharedTraceView = {
  token: string;
  mode: "unlisted" | "public";
  createdAt: string;
  problem: string;
  /** The owner's working, only when they chose to include it. */
  attempt: string | null;
  diagnosis: Omit<Diagnosis, "practice">;
  challenge: (Omit<Practice, "answer" | "answerLatex" | "hints"> & { hints: string[] }) | null;
};

function practiceView(p: TraceRecord["practice"][number] & { revealed?: boolean }, index: number): PracticeView {
  const { answer: _a, answerLatex, ...rest } = p.problem;
  const solved = p.attempts.some((a) => a.correct);
  return { ...rest, index, attempts: p.attempts, solved, answerLatex: solved || p.revealed ? answerLatex : null };
}

export function ownerView(t: TraceRecord): TraceView {
  const { practice: _p, ...diagnosis } = t.diagnosis;
  return {
    id: t.id, createdAt: t.createdAt, updatedAt: t.updatedAt, input: t.input, diagnosis,
    practice: t.practice.map(practiceView), feedback: t.feedback, share: t.share, lessonId: t.lessonId,
  };
}

export function sharedView(t: TraceRecord): SharedTraceView {
  const { practice, ...d } = t.diagnosis;
  const withAttempt = t.share.includeAttempt;
  const diagnosis: SharedTraceView["diagnosis"] = withAttempt
    ? d
    : {
        ...d,
        // The concept, not the person: no steps, no named mistake, no evidence about their working.
        steps: [], firstError: null, misconception: null, evidence: [], ledger: [], category: "none",
        status: d.status === "unsupported" || d.status === "needs-clarification" ? d.status : "no-attempt",
        next: { action: "practice", text: "Read the worked solution, play with the picture, then try the challenge." },
        scene: d.scene && "student" in d.scene ? ({ ...d.scene, student: null, ...("studentLatex" in d.scene ? { studentLatex: null } : {}) } as typeof d.scene) : d.scene,
      };
  const { answer: _a, answerLatex: _l, ...challenge } = practice ?? ({} as Practice);
  return {
    token: t.share.token!, mode: t.share.mode as "unlisted" | "public", createdAt: t.createdAt,
    problem: t.input.problem, attempt: withAttempt ? t.input.attempt : null, diagnosis,
    challenge: practice ? (challenge as SharedTraceView["challenge"]) : null,
  };
}
