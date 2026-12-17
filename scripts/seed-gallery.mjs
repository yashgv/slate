// Seed the public gallery from the built-in labs: each lab becomes a lesson with
// no model call (every scene is a trusted template), is rendered, and is shared
// with a public link. Lessons belong to one "seed" account so they can be managed
// (unshared, deleted) later from that account. Safe to re-run: labs whose lesson
// is already public are skipped.
//
//   B=https://slate.eivora.app SEED_EMAIL=gallery@example.com SEED_PASSWORD='...' node scripts/seed-gallery.mjs [lab ...]
const B = (process.env.B || "http://localhost:3000").replace(/\/+$/, "");
const EMAIL = process.env.SEED_EMAIL;
const PASSWORD = process.env.SEED_PASSWORD;
const QUALITY = process.env.QUALITY || "hd";
const LABS = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["tangent", "secant", "riemann", "matrix", "descent", "descent-bumpy", "projectile", "sorting", "search"];
if (!EMAIL || !PASSWORD) {
  console.error("Set SEED_EMAIL and SEED_PASSWORD (the account that will own the gallery lessons).");
  process.exit(2);
}

const jar = new Map();
async function api(method, path, json) {
  const res = await fetch(B + path, {
    method,
    headers: {
      origin: B,
      cookie: [...jar].map(([k, v]) => k + "=" + v).join("; "),
      ...(json !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: json !== undefined ? JSON.stringify(json) : undefined,
    redirect: "manual",
  });
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const i = pair.indexOf("=");
    jar.set(pair.slice(0, i), pair.slice(i + 1));
  }
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await api("GET", "/api/auth/session"); // first visit: a browser identity cookie
let r = await api("POST", "/api/auth/signup", { email: EMAIL, password: PASSWORD, name: "Slate Gallery" });
if (r.status === 409) r = await api("POST", "/api/auth/signin", { email: EMAIL, password: PASSWORD });
if (r.status >= 300) throw new Error("sign-in failed: " + r.status + " " + JSON.stringify(r.body));
console.log("signed in as", EMAIL);

const already = new Set(((await api("GET", "/api/gallery?limit=100")).body.items ?? []).map((i) => i.title));

for (const lab of LABS) {
  const made = await api("POST", "/api/labs/" + lab + "/lesson", { options: { quality: QUALITY } });
  if (made.status !== 201) {
    console.log(lab.padEnd(14), "skipped:", made.status, made.body.error ?? "");
    continue;
  }
  const id = made.body.id;
  const title = (await api("GET", "/api/lessons/" + id)).body.plan?.title;
  if (already.has(title)) {
    await api("DELETE", "/api/lessons/" + id);
    console.log(lab.padEnd(14), "already in the gallery");
    continue;
  }
  const started = Date.now();
  const render = await api("POST", "/api/lessons/" + id + "/render", {});
  if (render.status !== 202) {
    console.log(lab.padEnd(14), "render refused:", render.status, render.body.error ?? "");
    continue;
  }
  let lesson;
  for (;;) {
    await sleep(10_000);
    lesson = (await api("GET", "/api/lessons/" + id)).body;
    if (lesson.status === "ready" || lesson.status === "failed" || Date.now() - started > 40 * 60_000) break;
    process.stdout.write(".");
  }
  const secs = Math.round((Date.now() - started) / 1000);
  if (lesson.status !== "ready") {
    console.log("\n" + lab.padEnd(14), "render", lesson.status, "after", secs + "s:", lesson.error ?? "");
    continue;
  }
  const share = await api("POST", "/api/lessons/" + id + "/shares", { mode: "public" });
  console.log("\n" + lab.padEnd(14), "ready in", secs + "s ->", B + (share.body.link?.path ?? "?"));
}
