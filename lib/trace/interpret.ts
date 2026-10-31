/**
 * When the parser cannot read a learner's text ("then I squared both bits and
 * got x squared plus 4"), a model may rewrite it as a problem and steps in
 * plain syntax. That is all the model does: the rewrite is validated by Zod,
 * then diagnosed by the deterministic engine like any other input, and the
 * result is flagged as model-read (`interpreted`, ledger status
 * `requires_review`) until the learner confirms it says what they meant.
 *
 * Only called on the learner's request, never automatically.
 */
import { z } from "zod";
import { chat, extractJson } from "@/lib/openrouter";
import { planChain } from "@/lib/models";
import { diagnose } from "./engine";
import { VERIFIER_VERSION, type Diagnosis, type TraceInput } from "./schema";

const Reading = z.object({
  problem: z.string().min(3).max(300),
  steps: z.array(z.string().max(300)).max(20),
});

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["problem", "steps"],
  properties: {
    problem: { type: "string", description: "The task as a short command in plain syntax, e.g. 'Differentiate sin(x^2)' or 'Expand (x+2)^2'" },
    steps: { type: "array", items: { type: "string" }, description: "Each step of the student's working as one expression in plain syntax (x^2, 2*x, sin(x)), in order; no words" },
  },
} as const;

export class InterpretError extends Error {}

export async function interpret(input: TraceInput, signal?: AbortSignal): Promise<{ diagnosis: Diagnosis; reading: z.infer<typeof Reading>; model: string }> {
  const res = await chat({
    purpose: "trace-interpret",
    models: planChain(),
    temperature: 0,
    maxTokens: 1200,
    reasoning: false,
    timeoutMs: 30_000,
    budgetMs: 45_000,
    signal,
    jsonSchema: { name: "trace_reading", schema: SCHEMA },
    messages: [
      {
        role: "system",
        content: [
          "You transcribe a student's maths problem and working into plain syntax. You do not solve, correct or judge anything.",
          "Copy the student's steps exactly as they wrote them, mistakes included. Never fix an error. Never add a step they did not write.",
          "Plain syntax: ^ for powers, * where multiplication is meant, sin(x), cos(x), exp(x), ln(x), sqrt(x). One expression per step, no '=' and no words.",
          "Return only the JSON object.",
        ].join("\n"),
      },
      {
        role: "user",
        content: "PROBLEM:\n" + input.problem + "\n\nSTUDENT'S WORKING:\n" + (input.attempt || "(none)") + (input.note ? "\n\nWHAT THEY SAY THEY DID:\n" + input.note : ""),
      },
    ],
    accept: (text) => {
      try {
        Reading.parse(extractJson(text));
        return null;
      } catch {
        return "not a valid reading";
      }
    },
  });
  const parsed = Reading.safeParse(extractJson(res.text));
  if (!parsed.success) throw new InterpretError("The model's reading was malformed.");
  const reading = parsed.data;
  const d = diagnose({ ...input, problem: reading.problem, attempt: reading.steps.join("\n") });
  // Every verdict now rests on a reading the learner has not confirmed.
  const ledger = [
    {
      step: -1, from: "\\text{your text}", to: null, claim: "the problem and steps were read as you meant them",
      method: "none" as const, status: "requires_review" as const, strength: "none" as const, assumptions: ["read by " + res.model],
      diagnostic: { code: "model-reading" }, verifier: VERIFIER_VERSION,
    },
    ...d.ledger,
  ];
  return { diagnosis: { ...d, ledger, interpreted: true }, reading, model: res.model };
}
