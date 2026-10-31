import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, loadLesson } from "@/lib/access";
import { classify } from "@/lib/domains";
import { recordAttempt } from "@/lib/library";
import * as store from "@/lib/store";
import { makeQuiz, practiceQuestion } from "@/lib/tutor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

type Ctx = { params: Promise<{ id: string }> };

const Body = z.discriminatedUnion("action", [
  /** Write the understanding check (replaces an earlier one). */
  z.object({ action: z.literal("generate") }),
  /** Record an answer. */
  z.object({ action: z.literal("answer"), questionId: z.string().max(20), choice: z.number().int().min(0).max(5) }),
  /** A fresh question aimed at the misconception behind a wrong answer. */
  z.object({ action: z.literal("practice"), questionId: z.string().max(20), choice: z.number().int().min(0).max(5) }),
]);

const MAX_QUESTIONS = 20;

export async function POST(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { lesson } = await loadLesson(id, "write");
    if (!lesson.plan) throw new HttpError("There is no lesson to ask about yet.", 409);
    const body = Body.parse(await req.json());

    if (body.action === "generate") {
      const quiz = await makeQuiz(lesson, req.signal);
      const next = await store.update(id, (l) => {
        l.quiz = quiz;
        return l;
      });
      return NextResponse.json({ quiz: next.quiz, attempts: next.attempts });
    }

    // Questions live in the quiz and in explanation branches.
    const all = [...(lesson.quiz?.questions ?? []), ...lesson.branches.flatMap((b) => (b.check ? [b.check] : []))];
    const question = all.find((q) => q.id === body.questionId);
    if (!question || !question.choices[body.choice]) throw new HttpError("No such question or answer.", 404);

    if (body.action === "answer") {
      const correct = question.choices[body.choice].correct;
      // Into the practice ledger too: independent only when it is the first answer to this question.
      recordAttempt(lesson.owner, {
        source: { type: "lesson", id },
        itemId: question.id,
        domain: classify(lesson.prompt).domain,
        concept: lesson.plan?.title ?? "",
        kind: question.kind,
        correct,
        independent: !lesson.attempts.some((x) => x.questionId === question.id),
      });
      const next = await store.update(id, (l) => {
        l.attempts = [...l.attempts, { questionId: question.id, choice: body.choice, correct, at: new Date().toISOString() }].slice(-300);
        return l;
      });
      return NextResponse.json({ correct, attempts: next.attempts });
    }

    if ((lesson.quiz?.questions.length ?? 0) >= MAX_QUESTIONS) throw new HttpError("That's plenty of practice for one lesson.", 409);
    const fresh = await practiceQuestion(lesson, question, body.choice, req.signal);
    const next = await store.update(id, (l) => {
      l.quiz = l.quiz
        ? { ...l.quiz, questions: [...l.quiz.questions, fresh] }
        : { questions: [fresh], model: "practice", createdAt: new Date().toISOString() };
      return l;
    });
    return NextResponse.json({ quiz: next.quiz, question: fresh });
  } catch (e) {
    return errorResponse(e, "Could not write the questions. Try again in a moment.");
  }
}
