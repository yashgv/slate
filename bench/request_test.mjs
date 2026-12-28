/**
 * Runs bench/requests.json through a real Slate server, for watching and scoring.
 *
 *   node bench/request_test.mjs plan   --out <dir> [--set requests|heldOut|heldOut2] [--only m1,p2] [--jobs 3] [--url http://127.0.0.1:3000]
 *   node bench/request_test.mjs render --out <dir> [--only ...]
 *
 * `plan` spends about one model request each, skips what is already planned, and
 * stops at the first sign that the daily quota is gone. `render` makes the videos.
 * State is in <dir>/results.json, so either can be stopped and run again.
 */
import fs from "node:fs";
import path from "node:path";

const [mode, ...rest] = process.argv.slice(2);
const arg = (name, fallback) => (rest.includes("--" + name) ? rest[rest.indexOf("--" + name) + 1] : fallback);
const out = arg("out");
if (!["plan", "render"].includes(mode) || !out) throw new Error("usage: request_test.mjs plan|render --out <dir>");
const base = arg("url", "http://127.0.0.1:3000");
const only = arg("only")?.split(",");
const suite = JSON.parse(fs.readFileSync(new URL("./requests.json", import.meta.url), "utf8"));
const wanted = suite[arg("set", "requests")].filter((r) => !only || only.includes(r.id));
fs.mkdirSync(out, { recursive: true });
const file = path.join(out, "results.json");
const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { cookie: "", results: {} };
const save = () => fs.writeFileSync(file, JSON.stringify(state, null, 1));

async function api(method, url, body) {
  const r = await fetch(base + url, {
    method, headers: { "content-type": "application/json", origin: base, cookie: state.cookie }, body: body && JSON.stringify(body),
  });
  const set = r.headers.getSetCookie();
  if (set.length) state.cookie = set.map((c) => c.split(";")[0]).join("; ");
  return r.json();
}
const settle = async (id, busy) => {
  for (;;) {
    await new Promise((r) => setTimeout(r, 1500));
    const got = await api("GET", "/api/lessons/" + id);
    const lesson = got.lesson ?? got;
    if (!busy.includes(lesson.status)) return lesson;
  }
};
let stop = false;
async function pool(items, size, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length && !stop) await work(queue.shift());
  }));
}

await api("GET", "/api/lessons"); // one guest session for the whole run
const options = { aspect: "16:9", quality: "preview", seconds: 45, preset: "slate", level: "school", space: "auto", approach: "intuition" };

if (mode === "plan") {
  await pool(wanted.filter((r) => !state.results[r.id]?.plan), Number(arg("jobs", 3)), async (r) => {
    const t = Date.now();
    const made = await api("POST", "/api/lessons", { prompt: r.prompt, options });
    const lesson = made.id ? await settle(made.id, ["planning", "queued", "new"]) : { error: made.error };
    if (!lesson.plan) {
      console.log(r.id, "FAILED", String(lesson.error).slice(0, 300));
      state.results[r.id] = { error: lesson.error };
      if (/per-day|daily|quota/i.test(String(lesson.error))) stop = true;
    } else {
      state.results[r.id] = { lesson: made.id, seconds: Math.round((Date.now() - t) / 1000), model: lesson.planModel, plan: lesson.plan, checks: lesson.checks };
      console.log("\n" + r.id, state.results[r.id].seconds + "s", JSON.stringify(r.prompt));
      for (const s of lesson.plan.scenes) {
        const p = s.picture;
        console.log("  -", s.title, "|", p ? p.kind + " " + JSON.stringify(Object.fromEntries(Object.entries(p).filter(([k, v]) => k !== "kind" && (Array.isArray(v) ? v.length : v)))).slice(0, 700) : "NO PICTURE " + (s.interactive?.kind ?? "") + " " + s.visual.slice(0, 120));
      }
    }
    save();
  });
} else {
  await pool(wanted.filter((r) => state.results[r.id]?.plan && !state.results[r.id].video), Number(arg("jobs", 3)), async (r) => {
    const res = state.results[r.id];
    const t = Date.now();
    const started = await api("POST", "/api/lessons/" + res.lesson + "/render", {});
    const lesson = started.error ? { status: "refused", error: started.error } : await settle(res.lesson, ["rendering"]);
    Object.assign(res, { status: lesson.status, renderSeconds: Math.round((Date.now() - t) / 1000), code: lesson.codeModel, skipped: lesson.skipped, renderError: lesson.error });
    if (lesson.status === "ready") res.video = true;
    console.log(r.id, lesson.status, res.renderSeconds + "s", lesson.codeModel, (lesson.segments ?? []).map((s) => s.duration).join(","), lesson.error ?? "");
    save();
  });
}
save();
