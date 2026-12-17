/** Creating a lesson: shared by the lessons API and by "turn this trace into a lesson". */
import fs from "node:fs/promises";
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

/**
 * A remix: someone else's lesson, copied into a new lesson the caller owns,
 * opened through a live share link. The storyboard and its Math Checks come
 * across; the code does not (non-owners never see it). The video and key
 * frames are copied too, so an unchanged remix plays at once; editing the
 * storyboard marks it stale and a render redraws only what changed, mostly
 * from trusted templates and the code cache, often with no model call.
 */
export async function remixLesson(owner: string, source: Lesson, link: { token: string }): Promise<Lesson> {
  if (!source.plan) throw new Error("This lesson has no storyboard to remix yet.");
  const plan = Plan.parse(structuredClone(source.plan));
  const lesson = blank(owner, source.prompt, source.options, []);
  const checked = checkPlan(plan);
  lesson.plan = checked.plan;
  lesson.checks = checked.checks;
  lesson.planModel = "remix (no model)";
  lesson.brief = source.brief;
  lesson.status = "planned";
  lesson.stage = "Storyboard ready";
  lesson.remixOf = { token: link.token, title: source.plan.title };
  lesson.log.push({ at: lesson.createdAt, stage: "Remixed from \u201c" + source.plan.title + "\u201d" });
  await store.create(lesson);

  const files = [source.video?.file, ...source.frames.map((f) => f.file)].filter((f): f is string => Boolean(f));
  try {
    for (const f of files) await fs.copyFile(store.filePath(source.id, f), store.filePath(lesson.id, f));
    if (source.video) {
      await store.update(lesson.id, (l) => ({
        ...l,
        status: "ready",
        stage: "Ready",
        video: source.video,
        segments: source.segments,
        frames: source.frames,
        skipped: source.skipped,
        review: source.review,
        stale: false,
      }));
    }
  } catch (e: any) {
    // The storyboard alone is still a useful remix; the video can be rendered.
    log.warn("lesson.remix_copy_failed", { lesson: lesson.id, error: e?.message });
  }
  log.info("lesson.remixed", { lesson: lesson.id, from: source.id });
  return store.read(lesson.id);
}

export { Busy };
