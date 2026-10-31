/** Creating a lesson: shared by the lessons API and by "turn this trace into a lesson". */
import type { Lab } from "./labs";
import { log } from "./log";
import type { Lesson } from "./lesson";
import { checkPlan } from "./math/checks";
import { Busy, startPlan } from "./pipeline";
import type { Attachment } from "./planner";
import { Plan, type RenderOptions } from "./schema";
import * as store from "./store";

function blank(owner: string, prompt: string, options: RenderOptions, attachments: Attachment[]): Lesson {
  const now = new Date().toISOString();
  return {
    id: store.newId(),
    owner,
    createdAt: now,
    updatedAt: now,
    shared: false,
    prompt: prompt.trim(),
    options,
    attachments: attachments.map((a) => ({ name: a.name, mime: a.mime, size: a.data.length })),
    status: "draft",
    stage: "Starting…",
    error: null,
    log: [{ at: now, stage: "Lesson created" }],
    brief: null,
    plan: null,
    planModel: null,
    code: null,
    codeModel: null,
    checks: [],
    review: null,
    video: null,
    segments: [],
    frames: [],
    skipped: [],
    stale: false,
    branches: [],
    quiz: null,
    attempts: [],
  };
}

export async function newLesson(owner: string, prompt: string, options: RenderOptions, attachments: Attachment[] = []): Promise<Lesson> {
  const lesson = blank(owner, prompt, options, attachments);
  await store.create(lesson);
  // Kept beside the lesson so "redraft" can read them again.
  if (attachments.length) await store.writeJson(lesson.id, "attachments.json", attachments);
  startPlan(lesson.id, attachments);
  log.info("lesson.created", { lesson: lesson.id, promptChars: lesson.prompt.length, attachments: attachments.length });
  return lesson;
}

/**
 * A lesson built from a lab, with no model call: the storyboard is the lab
 * itself (title card, the experiment, the takeaway), so every scene compiles
 * through a trusted template and the video runs exactly the lab's trace.
 * It starts "planned": the learner edits it in Studio, then renders.
 */
export async function lessonFromLab(owner: string, lab: Lab, options: RenderOptions): Promise<Lesson> {
  const plan = Plan.parse({
    title: lab.title,
    story: lab.question + " " + lab.insight,
    insight: lab.insight.split(/(?<=\.)\s/)[0],
    scenes: [
      {
        id: 1,
        title: lab.title,
        goal: lab.question,
        narration: lab.question,
        frames: [{ t: 0, action: "TitleCard", duration: 3, detail: "The question, on its own." }],
      },
      {
        id: 2,
        title: lab.title,
        goal: lab.insight.split(/(?<=\.)\s/)[0],
        visual: lab.spec.prompt,
        narration: lab.spec.prompt.slice(0, 90),
        frames: [{ t: 0, action: "Header", duration: 1, detail: "Section title." }, { t: 1, action: lab.spec.kind === "matrix" ? "ApplyMatrix" : "Track", duration: 10, detail: "The experiment runs on its default settings." }],
        interactive: lab.spec,
      },
      {
        id: 3,
        title: "Why it works",
        goal: lab.insight,
        narration: lab.insight.split(/(?<=\.)\s/)[0].slice(0, 90),
        frames: [{ t: 0, action: "Outro", duration: 4, detail: "The takeaway." }],
      },
    ],
  });
  const lesson = blank(owner, "Lab: " + lab.title, { ...options, seconds: 30 }, []);
  const checked = checkPlan(plan);
  lesson.plan = checked.plan;
  lesson.checks = checked.checks;
  lesson.planModel = "lab template (no model)";
  lesson.brief = lab.question;
  lesson.status = "planned";
  lesson.stage = "Storyboard ready";
  lesson.log.push({ at: lesson.createdAt, stage: "Storyboard built from the " + lab.id + " lab" });
  await store.create(lesson);
  log.info("lesson.from_lab", { lesson: lesson.id, lab: lab.id });
  return lesson;
}

export { Busy };
