# Slate

**Know what your class is thinking before you start teaching.** Slate is a
five-minute maths warm-up: students answer on their phones, Slate groups the
class by the mistake behind each answer, the teacher shows why it happens,
everyone tries again, and the next warm-up is chosen from what is still wrong.
Around it are tools for one learner: a step checker, labs and animated lessons.

| Experience | Route | What it is |
|---|---|---|
| **Classroom** | `/app/teach` | The daily warm-up (below). Board at `/board/<id>`, students at `/join/<code>`, a sample class at `/demo`. |
| **Explore** | `/app` | One input for any request. A deterministic classifier ([lib/domains.ts](lib/domains.ts)) reads the domain, concept and teaching approach, offers a matching lab or Trace, and states the scope plainly. |
| **Trace** | `/app/trace` | The deterministic reasoning checker (below). Unchanged in authority: no model decides correctness. |
| **Motion** | `/lesson/[id]` | Manim lessons from a typed, versioned storyboard; trusted templates first, sandboxed generated code otherwise. |
| **Lab** | `/app/lab` | Experiments computed in the browser by [lib/sim.ts](lib/sim.ts) and [lib/interactive.ts](lib/interactive.ts), the same functions the Manim templates embed. Predict-before-reveal questions with computed answer keys ([lib/predict.ts](lib/predict.ts)). A lab becomes a lesson with no model call. |
| **Practice** | `/app/practice` | Every answer from every experience goes into one ledger; progress counts only first tries without help ([lib/progress.ts](lib/progress.ts)). |
| **Studio** | `/app/studio` | Lessons and traces; storyboard editing, preview/final render, collections and revocable share links. |

Architecture decisions, the data model and what is not built yet:
[docs/architecture.md](docs/architecture.md). Running, backups and restore:
[docs/operations.md](docs/operations.md).

## Classroom

```
warm-up (suggested or your own) ─▶ students join with a code, nickname only
   ─▶ answers checked by Trace, hidden ─▶ REVEAL: grouped by mistake, counts only
   ─▶ the mistake up close: a question, why, the picture ─▶ RETRY: same idea, new numbers
   ─▶ what changed ─▶ the next warm-up, with its reason
```

- **No model call, no render.** Everything rests on the Trace engine.
- [lib/class/model.ts](lib/class/model.ts) is pure: grouping, before and after, the
  suggestion. The live board and the demo use the same functions and the same screen.
- **What may be projected.** Counts and maths in the problem's own letters. Never names;
  an answer using other letters is counted under "Needs your review" and not shown.
- **The next warm-up** ([suggestNext](lib/class/model.ts)): a mistake still there after the
  last retry; else the same idea asked cold, if only the retry went well; else one from a few warm-ups ago; else the next topic if at least 80% were
  right; else the same topic. It always says which numbers it used.
- **Students** are a hash that differs per warm-up. Nicknames and answers are deleted after
  30 days ([lib/class/store.ts](lib/class/store.ts) `purge`, run when a class is opened or a warm-up starts).
- **Is it a daily habit?** `/api/metrics` reports `classroom.teachersThreePlusThisWeek`.

## Slate Trace

```
problem + your working ──▶ read each line (asks if a line has two readings)
                       ──▶ verified answer (exact polynomials · symbolic derivatives)
                       ──▶ check every step in order ──▶ first wrong step + evidence
                       ──▶ misconception, only if your step provably equals that mistake
                       ──▶ interactive scene (browser) · explanation at 4 depths · ledger
                       ──▶ a new problem, checked ──▶ progress from what you solved
```

Deterministic from end to end ([lib/trace/](lib/trace)): no model call, no
render, about 1 ms per diagnosis, and the same code runs on the landing page
demo, the server and the share page.

| Checks today | How |
|---|---|
| Linear equations in one unknown | exact fractions: a step is right when it has the same solution ([lib/trace/exact.ts](lib/trace/exact.ts)) |
| Fractions: one +, −, × or ÷ | exact fractions, lowest terms required |
| Expanding, factoring | exact: polynomials compared term by term |
| Simplifying | exact for polynomials; sampled at many points otherwise |
| Substituting values | exact arithmetic (and the bracket-less negative in a power) |
| Derivatives: power, product, chain rules | symbolic derivative, compared at many points |
| Not yet: integration, quadratic and simultaneous equations, limits, proofs, linear algebra | said plainly; offered as an animated lesson instead |

**Math Evidence Ledger.** Every step records what it was compared with, the
claim, the method, a status and its strength
([lib/trace/schema.ts](lib/trace/schema.ts) `Evidence`):

- `verified` + `exact`: a proof of the stated claim (polynomial identity, exact arithmetic).
- `verified` + `sampled`: agreement at N sample points. Strong evidence, never shown as proof.
- `failed` + `counterexample`: a point where the step and the truth differ.
- `unverified`: could not be tested (unreadable, no evaluable points, out of scope).
- `requires_review`: rests on a model's transcription of the learner's text, not yet confirmed.

**Misconceptions** ([lib/trace/misconceptions.ts](lib/trace/misconceptions.ts))
are named only when the wrong step is *equal* to the expression that mistake
produces (missing cross term, forgot the inner derivative, product of
derivatives, a negative losing its brackets, …). Otherwise Slate shows the
evidence and says nothing about why.

**Messy input** is normalised (`x²`, `2xcos(x^2)`, `sin x`, `·`, `−`, pasted LaTeX).
Lines with two honest readings (`sin x^2`, `1/2x`, `e^2x`) get one question,
not a guess. Unreadable working can, on request, be transcribed by a model
([lib/trace/interpret.ts](lib/trace/interpret.ts)); the transcription is
validated, re-checked by the engine and marked `requires_review`.

**Progress** ([lib/trace/skills.ts](lib/trace/skills.ts)) is computed only from
independent work: *not yet assessed → practising → solved once → solved on
different problems*. No score, no streak. Suggestions cite the records they
come from and can be dismissed.

**Sharing**: private by default; unlisted or public links (`/s/<token>`) show
the problem, the checked explanation, the interactive picture and a challenge
(checked on the server; the answer key is never sent), never the owner's
working unless they include it. Links can be revoked or replaced. Public pages
are indexable with canonical URLs; unlisted ones are `noindex`. `/embed/<token>`
is the only route other sites may frame.

**Benchmark** ([bench/trace-cases.json](bench/trace-cases.json),
[bench/trace-heldout.json](bench/trace-heldout.json), `npx vitest run tests/trace.benchmark.test.ts`):
hand-labelled attempts, written by the author. The held-out set was run once
before any change: status right on 24/24, wrong step located 13/13,
misconception named 8/11 (the 3 misses were moves not in the catalogue; they
were added afterwards), **0 wrongly named, 0 wrong working called correct, 0
false alarms**. Small and self-labelled: an engineering regression suite, not
an independent accuracy claim.

How Slate compares with other tools, with sources: [docs/competitive.md](docs/competitive.md).

## Animated lessons

Describe a concept, a proof or a homework problem. Slate storyboards an
animated lesson, checks its mathematics, renders it with Manim, lets you
explore the mathematics live, explains any step you get stuck on, and tests
whether it clicked.

```
prompt + files ──▶ BRIEF ──▶ STORYBOARD (typed scene spec) ──▶ MATH CHECKS ──▶ bounded repair
                                     │                                │
                                     ▼                                ▼
                        you edit, re-check            CODE ──▶ check every scene ──▶ RENDER ──▶ REVIEW/POLISH
                                                         ▲            │                          │
                                                         └─ repair ◀──┘                          ▼
                                                                                     video + segments + render checks
                                                                                                 │
           ┌─────────────────────────────────────────────────────────────────────────────────────┘
           ▼
   LESSON STUDIO: player with scene timeline · derivation · live canvas · Math Checks
                  "I'm lost here" (scene-grounded, checked) · understanding check
```

---

## The learning loop

1. **Create.** Describe what isn't clicking, pick how to explain it
   (*intuition first*, *step-by-step*, *geometric*, *exam prep*) and the level.
   Video options (look, 2D/3D, aspect, quality, length) stay behind a disclosure.
2. **Storyboard.** A typed scene specification (see below) you can read, edit
   and re-check before spending render time.
3. **Watch.** The player's timeline is built from the real per-scene segments
   the renderer measured; the scene rail, derivation and checks follow the
   playhead.
4. **Explore.** Scenes with a live model get a canvas: a point riding a curve
   with its tangent, a secant with `h` on a slider, Riemann rectangles
   multiplying, a 2×2 matrix acting on the plane. It's computed in the browser
   from the same scene spec as the video, with no model call and no render per
   slider move. A scene without a validated model is never labelled interactive.
5. **I'm lost here.** Pause anywhere and ask. Slate captures the scene, the
   moment and the beat on screen, and answers in one of four modes (explain
   intuitively · show it visually · walk through every step · simpler example),
   grounded in that scene only. Every step it writes is run through Math
   Checks, and one bounded correction is attempted if a step fails. Answers are
   stored as **branches** of the scene: the original is never replaced, and
   "show it visually" can render its alternative scene as its own clip.
6. **Check your understanding.** Three questions (a concept, an application, a
   common trap). A question whose own answer fails its maths check is never
   shown. A wrong answer names the misconception, links back to its scene,
   offers a different explanation and writes a fresh practice question.
   Scores come only from answers recorded on the server.

## Math Checks: what they do, and what they don't claim

Mathematical correctness is checked deterministically ([lib/math](lib/math)),
before a lesson is called ready, by a small LaTeX parser and a numerical
evaluator (derivatives, integrals, sums and limits are computed numerically):

| Check | How |
|---|---|
| **Derivation links** | each `equals` step is compared with the previous one at 16 random points; `limit` steps by taking the limit numerically; equation-solving chains by substituting the final solution into every step |
| **Equations** | `a = b = c` chains; constants evaluated exactly; identities tested at random points. A non-identity with free variables is a *warning* (it may be an equation to solve), never a false failure |
| **Notation** | unbalanced braces, `\left`/`\right` pairs, unicode, environments MathTex won't take |
| **Domains** | every plotted `f(x) = … on [a, b]` is sampled across its interval |
| **Interactive models** | compile, evaluate across their range, parameters in range; a failing model is removed and reported |
| **Video matches lesson** | each storyboard formula is looked for in its scene's generated code |
| **Render** | each scene's clip exists and has a real duration; formulas MathTex had to simplify; the final MP4 exists and is playable |

Every result is **passed**, **warning**, **failed** or **not checked**.
Notation the checker can't evaluate (vectors, matrices, sets, `\cdots`) is
reported as not checked, never as passed. A pass means "numerically
consistent", which is strong evidence but not a proof, and the UI says so.
When the storyboard's maths fails, the failing scene gets one targeted re-draft
with the diagnostics (at most two scenes), and the re-draft is kept only if it
fails fewer checks.

## The scene specification

The storyboard ([lib/schema.ts](lib/schema.ts), `schemaVersion: 2`) is the
source of truth. The video's code is generated from it, and the derivation
panel, the canvas, the checks and the tutor all read the same spec, so they
describe one explanation. Each scene has:

- `goal`, `visual`, `narration`
- `equations` (exact LaTeX shown on screen)
- `derivation` (steps with a relation and a reason; each step is also in `equations`)
- `objects` and timed `frames`
- `interactive` (an optional live model)

Older plans are upgraded on read.

---

## Why the videos come out right

1. **A maths director, not a slide writer.** The planner finds the question,
   the single insight, the picture that carries it and a concrete instance
   before anything is drawn (in the same call that writes the storyboard;
   `PLAN_MODE=brief` restores the older separate brief call). The storyboard follows the 3Blue1Brown rules: open
   on a question, concrete before abstract, one moving image per scene, show
   then write, colour as meaning. A **notation key** fixes one colour per symbol.
2. **Compute, never eyeball.** [`renderer/motionkit.py`](renderer/motionkit.py)
   ships a maths toolkit with every script; each helper computes from the actual
   function, so the drawing can't disagree with the formula.
3. **Checked before and after rendering.** Every scene's code runs to the end
   (fast-forwarded) and is repaired before the real render. Afterwards a layout
   audit and a vision critic flag scenes; flagged ones are polished and kept
   only if they improved.

## When a render fails: fail fast, fix the cause, explain it

Most slow failures had one of two causes: a scene that **runs but is too
heavy to render in time** (typically a long 3D scene), or **the same crash
coming back** after every fix. The pipeline now handles both directly.

- **Render cost is predicted in the quick check.** The check skips
  animations, so on its own it could not see slowness. MotionKit now measures,
  per scene, the seconds of animation and the real per-frame cost (updaters
  plus drawing what moves), timed on the machine that will render. The
  renderer turns that into a predicted render time. A scene predicted to need
  more than `HEAVY_AT` (80%) of `RENDER_TIMEOUT` fails the check in seconds,
  with numbers the repair can act on. Example: "48 s of 3D animation is
  predicted to take ~265 s (limit 180 s); cut it to at most 22 s and drop the
  spheres and Arrow3D". It no longer times out at the end of a long render.
- **A repair ladder, per scene** ([lib/failures.ts](lib/failures.ts) classifies
  every error first):
  1. A deterministic fix where one exists: a too-heavy scene gets
     `time_scale` (every animation shortened in proportion, never below half
     length), with no model call. An unreachable or busy renderer is retried
     with backoff and never "repaired".
  2. A targeted model repair with the exact error (`REPAIR_ATTEMPTS`, default 1).
  3. If the same error comes back, a rewrite from the storyboard with the whole
     error history (`REWRITE_ATTEMPTS`, default 1). A fix that didn't work is
     never repeated.
  4. Then give up on that scene; the others render without it.
- **Errors that point at the line.** Manim's boxed tracebacks are mostly
  library frames, and a length cap used to cut off the generated script's own
  failing line. [renderer/tracebacks.py](renderer/tracebacks.py) rebuilds
  each one as the script's frames with their full source lines, two library
  frames, and the exception (11 KB → 0.4 KB), for the repair model and for you.
- **Fewer, smaller checks.** After a per-scene fix, only the changed scenes are
  re-checked. Fixing is capped by `PIPELINE_FIX_BUDGET_MIN` (8 min).
- **No doomed renders.** If nothing passes the check, there is no 10-minute
  render that would fail anyway: the lesson stops with a plain explanation. A
  scene that fails only in the real render gets one more rung (a crash is
  repaired; a timeout is rewritten at half the length), then a re-render,
  where scenes already rendered come from the cache.
- **Prevention.** The coder is given an animation budget per scene (2D: 30 s,
  3D: 12 s at preview; less for HD). The storyboard check warns about 3D scenes
  planned far over it, and repair hints name the real fixes for the commonest
  traps: too slow, and `Transform` on a live number ("operands could not be
  broadcast").
- **Explained.** Every step (crashed, too heavy, repaired, rewritten, gave up)
  is recorded on the lesson. The studio shows it live as "Repairs so far" and
  under a failure as "What happened".

The toolkit's 2D/3D helpers (`plot_in`, `self.trace`, `live_tangent`,
`secant_line`, `self.refine`, `self.derive`, `self.apply_matrix`,
`surface_plot`, `revolve`, `self.orbit`, …) are listed in
[lib/prompts.ts](lib/prompts.ts) (`MOTIONKIT_API`).

## Incremental by design: never pay twice for the same work

Every stage's output is stored under a hash of everything it depends on, so
unchanged inputs are reused instead of regenerated:

| Artifact | Keyed by | Where |
|---|---|---|
| Storyboard | prompt, options (not quality), attachments, planner prompt and models | `DATA_DIR/cache/plan` |
| Scene code | each scene's spec + the shared context (title, notation, style, options) | the lesson (`codeSpec`) |
| Checked file | the whole storyboard, once every scene passed the check | `DATA_DIR/cache/code` |
| Check result | scene code, toolkit, frame size, fps | renderer cache |
| Rendered clip | scene code, toolkit, resolution | renderer cache |
| Compiled formula | the LaTeX itself | renderer cache (`tex/`) |

- **Picture scenes.** For most school topics the storyboard names a picture and
  fills in its numbers or facts; Slate draws it. No model writes code for these scenes.
  [lib/pictures.ts](lib/pictures.ts) decides whether it can be drawn honestly, and
  the renderer has three sets:
  [picturekit.py](renderer/picturekit.py) (balance, journey, throw, tank, cubes, tiles,
  fractions, flow), [atlas.py](renderer/atlas.py) (timeline, chart, layers, comparison,
  scale, pyramid, causes, number line, mean, triangle, percent, place value, binary,
  search, cipher, loop, circuit, forces, wave, day and night, particles) and
  [diagrams.py](renderer/diagrams.py) (plant cell, volcano, river, heart, leaf, Earth,
  atom, Moon phases, atmosphere, pond food chain, computer, supply and demand, story).
  What is checked: every number a picture works out, and the fixed wording of the
  diagrams. What is not: the dates, amounts and sentences a model supplies for a
  timeline, chart, layers, comparison, scale, pyramid, causes or flow. Math Checks says
  so on each one, and a teacher should read them before using the video.
- **Choosing the picture.** The words of a request often say what the learner has to
  see ("causes of", "compare", "in order"). Slate tells the planner, asks for that one
  picture on its own if the storyboard comes back without it, and drops scenes that only
  pad. A ready-made picture is refused in a lesson about something else. If nothing in
  the storyboard can be drawn, one more short question asks for one or two pictures that
  can. Topics Slate can draw by itself still work when the model quota is used up.
  Other topics are hit and miss with free models: see [docs/request-test.md](docs/request-test.md).
- **Trusted templates.** Scenes made only of derivations, a graph with a
  tangent/secant/coefficient sweep, Riemann sums, a 2×2 matrix, or title/recap
  cards are compiled from the storyboard by [lib/templates.ts](lib/templates.ts)
  with no model call; every number they show is computed from the scene's own
  expression (tests check the emitted Python against `lib/math`). Anything
  else (free-form 3D, unknown beats or objects) goes to the model. `TEMPLATES=off` disables them.
- **Same request again:** the storyboard and the checked code are reused, and the
  renderer returns every clip from its cache. Two identical requests at once share one model call.
- **One scene edited:** only that scene is written again; the others keep their code and clips.
- **One scene failing:** only that scene climbs the repair ladder.
- **Restart:** an interrupted plan or render resumes once, from the last saved
  stage, the next time the lesson is opened. A renderer restart mid-job is resubmitted.
- **Re-render** of an up-to-date video asks for a fresh take (`fresh`).
- **First video before polishing:** the video is stored as soon as it renders;
  the review and polish pass (model-written scenes only) can only upgrade it.

Each run records its stage timings, model calls (purpose, model, latency,
tokens), cache hits and repairs on the lesson (`runs`) and as one
`pipeline.metrics` log line, which names the slowest stage.

---

## Models

| Stage | Chain (OpenRouter, free tier) |
|---|---|
| **Brief, storyboard, tutor, quiz, review** | `dots-studio/dots-3-note-preview` → `nvidia/nemotron-3.5-super-vl` → `google/gemma-4-31b-it` → `google/gemma-4-26b-a4b-it` (vision + structured output) |
| **Code** | `poolside/laguna-s-2.1` → `cohere/north-mini-code` → `nvidia/nemotron-3.5-lightning` → `nvidia/nemotron-3-ultra-550b-a55b` → … |
| **Repair, polish** | repair chain first, then the coders |

- **Fallback order:** each chain falls through on a 429, a cold start, an empty
  completion or a reply that fails validation. It then tries whatever OpenRouter
  currently lists as free, then **Gemini** if `GEMINI_API_KEY` is set.
- **Failures that skip the rest of the chain:** an invalid key (401) or the daily
  free-model cap fails the same way for every model, so Slate stops walking the
  chain and goes straight to the other provider.
- **Timeouts and cancellation:** every call has a per-model timeout and a chain
  budget, and cancelling a lesson aborts in-flight calls.
- **Provider choice:** `LLM_PROVIDER` picks `openrouter` (default), `gemini` or
  `ollama` (opt-in; it needs a local server and is never started for you).
  Override chains with `OPENROUTER_PLAN_MODELS` / `_CODE_MODELS` / `_FIX_MODELS`.

Free OpenRouter models allow ~20 requests/min and 50/day per key (1,000/day
with $10 of credits). A video takes roughly 8–25 requests; an explanation 1–2;
a quiz 1.

---

## Run it locally

```bash
npm install
cp .env.example .env.local     # add OPENROUTER_API_KEY (https://openrouter.ai/keys)
npm run dev                    # http://localhost:3000
```

The renderer (Manim) runs separately:

```bash
cd renderer && docker build -t slate-renderer .
docker run --rm -p 8000:8000 -e RENDERER_TOKEN=change-me slate-renderer
```

Lessons are stored under `.data/` (set `DATA_DIR` to move it).

### Tests

```bash
npm test          # math engine, scene spec, templates, caches, pipeline orchestration (no network)
npm run typecheck
npm run build
cd renderer && python -m unittest test_cache test_tracebacks test_pictures   # caches, time_scale, every picture drawn (needs manim)
```

Request benchmark: 30 requests as a teacher would type them, across six subjects,
and two held-out sets of 12 ([bench/requests.json](bench/requests.json)). It needs a running
Slate with a model key and spends about one free request each. Someone then watches
every video and gives it three marks: on topic, correct, usable. Results are in
[docs/request-test.md](docs/request-test.md).

```bash
node bench/request_test.mjs plan   --out runs/a
node bench/request_test.mjs render --out runs/a
```

Renderer benchmark (real Manim, no model calls): cold and warm check/render
timings, median and p95, for every file in `bench/fixtures`:

```bash
npx vite-node bench/gen-fixtures.ts      # compile bench/plans.ts with the templates
python bench/render_bench.py --url http://localhost:8765 --token tok --runs 3
```

The pipeline integration tests drive a real renderer with only the model API
stubbed, and spend no quota. They cover:

- plan, Math Checks, code, check, render, review, storing the video, render
  checks and cancel;
- the repair ladder: a too-heavy scene caught by the check and slimmed, and a
  repeating crash that escalates and stops without a full render.

The small render budget below makes the heavy path testable:

```bash
docker run -d -p 8765:8000 -e RENDERER_TOKEN=tok -e RENDER_TIMEOUT=90 -e HEAVY_AT=0.5 slate-renderer
SLATE_RENDERER_TEST=http://localhost:8765 npx vitest run tests/pipeline.integration.test.ts
```

---

## Deploy on AWS (one EC2 instance)

Two containers on one machine ([docker-compose.yml](docker-compose.yml)):

- **web:** Next.js, which runs the lesson pipeline and stores lessons on the `lessons` volume.
- **renderer:** Manim. It sits on an **internal network with no internet
  access**, holds no API keys, and only `web` can reach it.

1. **Launch an instance.** Ubuntu 24.04, the largest free-tier-eligible type
   your account offers (2 GB RAM if available), 30 GB disk. Open port 80; SSH
   (22) to your IP only.
2. **Add swap.** Manim with LaTeX and the Next.js build need more than 1 GB:
   ```bash
   sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```
3. **Install Docker and start Slate:**
   ```bash
   curl -fsSL https://get.docker.com | sudo sh
   git clone <your repo> slate && cd slate
   cp .env.example .env
   # in .env: OPENROUTER_API_KEY, a long random RENDERER_TOKEN, SLATE_PASSWORD
   sudo docker compose up -d --build      # the first build takes a while
   ```
4. Open `http://<instance public IP>`. Keep `SLATE_PASSWORD` set on a public IP:
   anyone who reaches the app can spend your quota and CPU.

**Operations.**
- **Health:** `curl localhost/api/health?deep=1` reports whether the renderer
  is reachable and current, and which providers are configured.
- **Logs:** `docker compose logs -f web` prints one JSON line per event, with
  keys redacted.
- **Updates:** `git pull && docker compose up -d --build`. Lessons survive on
  the `lessons` volume.

**Resource limits (all in `.env`):**

| Setting | Default | Effect |
|---|---|---|
| `PIPELINE_CONCURRENCY` / `PIPELINE_QUEUE` | 1 / 6 | renders at once / lessons waiting (the page shows the queue position) |
| `RENDER_CONCURRENCY` | 1 | Manim processes at once |
| `MAX_QUEUED_JOBS` | 4 | renderer queue; beyond it new jobs get a 429 |
| `RENDER_TIMEOUT` / `JOB_TIMEOUT` | 600 s / 1620 s | per scene / per job |
| `SCENE_MEMORY_MB` / `SCENE_FILE_MB` | 3072 / 512 | per-scene caps (virtual memory, largest file), applied with `prlimit` |
| `WEB_MEM_LIMIT` / `RENDERER_MEM_LIMIT` | 512m / 1200m | container memory |
| `SCENE_CACHE_MAX_MB` | 1024 | scene cache, pruned least-recently-used |
| `MAX_LESSONS` / `MAX_STORAGE_MB` | 300 / 3000 | lesson storage; the oldest finished lessons go first |
| `POLISH_ROUNDS` | 2 | review-and-polish rounds (0 saves model calls) |
| `PIPELINE_FIX_BUDGET_MIN` | 8 | minutes of check-and-repair before the real render |
| `HEAVY_AT` | 0.8 | share of `RENDER_TIMEOUT` a scene may be predicted to need before the check rejects it as too heavy |

On a small instance, 2D scenes take tens of seconds each and 3D scenes minutes,
so a 45-second video takes roughly 5–15 minutes; use **Preview** quality. For
HTTPS, put a domain on the instance and run Caddy or nginx in front of port 80.
Check AWS's current free-tier terms for your account.

---

## Lessons, privacy and reliability

- **Identity.** Accounts are optional. An anonymous, HttpOnly owner cookie makes
  each lesson private to the browser that made it; signing up or in (email and
  password, scrypt-hashed; sessions stored as SHA-256 hashes) links that browser
  to the account, so the work follows the user to every browser they sign in on.
  Signing out rotates the browser identity. Other people, and unknown ids, get a 404.
- **Sharing.** A lesson or collection is private until its owner creates a share
  link: a random 128-bit token, unlisted or public, optionally expiring, revocable
  one link at a time ([lib/shares.ts](lib/shares.ts)). Viewers can watch, explore
  and read the checks, but never see the code or the owner's answers.
- **Lifecycle.** `draft → planning → planned → rendering → ready`, or `failed`.
  - Only one operation runs per lesson at a time.
  - A failed or cancelled step returns the lesson to its last stable state and
    keeps all earlier work. A re-render replaces the video only once the new
    one is stored.
  - Editing a rendered storyboard marks the video as possibly stale.
- **Restarts.** The pipeline runs on the server, so refreshing or closing the
  tab doesn't interrupt it. If the server restarts mid-step, the lesson says
  so and offers to run the step again.
- **Storage.** Videos are copied out of the renderer into the lesson folder
  (the renderer keeps job files for an hour only) and streamed with range
  support; `?download=1` saves the MP4.

## Safety model

Generated code is executed, so the guard is layered:

| Layer | What it does |
|---|---|
| **AST allowlist** ([renderer/sandbox.py](renderer/sandbox.py)) | Only `manim` / `numpy` / `math` and Slate's own drawing modules can be imported; rejects `eval`/`exec`/`open`/`__import__`/`getattr`/…, dunder escapes and asset loaders. |
| **No network** | The renderer container is on an `internal` Docker network: generated code cannot reach the internet. |
| **Resource caps** | Per-scene virtual memory and file-size limits (`prlimit`), wall-clock timeouts, a process-group kill on timeout or cancel (LaTeX children included), `pids_limit`, container memory limits. |
| **No secrets** | The Manim process gets a hand-built environment; the renderer holds only its shared token. |
| **Least privilege** | Both containers run as non-root, with `cap_drop: ALL` and `no-new-privileges`. |
| **Authenticated renderer** | `/render`, `/jobs` and `/files` all need `RENDERER_TOKEN`. |
| **App** | Per-request CSP with nonces (no inline script without one), CSRF refusal of cross-site writes, rate limits on sign-in, generation and writes ([lib/ratelimit.ts](lib/ratelimit.ts)), an audit log of sign-ins, sharing and deletion; `SLATE_PASSWORD` gate; owner checks on every lesson route; validated ids and file names (only files a lesson lists are served); size limits on prompts, attachments and explanations; user-facing errors never include stack traces, paths or keys. |

---

## Layout

```
app/
  page.tsx                         Create: composer + your lessons
  lesson/[id]/page.tsx             the lesson studio
  api/lessons/                     list, create (starts planning)
  api/lessons/[id]/                read, edit storyboard / share, delete
    render/  plan/  explain/  quiz/  branches/[branchId]/  files/[name]/
  api/health/                      liveness; ?deep=1 readiness
components/
  create/                          Composer, RecentLessons
  studio/                          Studio, Player, SceneRail, DerivationPanel, ExplorePanel, Diagnostics,
                                   InteractiveCanvas, ChecksPanel, LostPanel, QuizSection,
                                   QuestionCard, StoryboardEditor, StoryboardPreview, PipelineProgress
  math/Tex.tsx                     KaTeX + prose with inline maths
lib/
  pipeline.ts                      server-side plan / render / clip pipeline, queue, cancel, recovery
  planner.ts  codegen.ts  review.ts  tutor.ts   the model-backed stages
  math/parse.ts evaluate.ts checks.ts           deterministic Math Checks
  interactive.ts                   live models (shared by server validation and the canvas)
  schema.ts                        the scene specification (Zod + JSON Schema)
  lesson.ts  store.ts  access.ts   lesson model, file storage, ownership
  openrouter.ts gemini.ts ollama.ts models.ts   providers and fallback
renderer/
  main.py                          FastAPI: /render, /jobs/{id} (GET, DELETE), /files, /health
  motionkit.py  sandbox.py         the toolkit and the AST guard
  picturekit.py  atlas.py  diagrams.py   picture scenes
  art/  fonts/                     the SVG drawings, the bundled typeface
tests/                             vitest: math, schema, store, repair ladder, pipeline integration
```

---

## Known limits

- **Quota:** OpenRouter's free tier (50 requests/day) covers a few videos a day.
  Set `GEMINI_API_KEY` for a fallback.
- **Math Checks are numerical:** they catch wrong algebra, wrong constants and
  wrong limits. They don't prove theorems or check prose, and they can't
  evaluate vectors, matrices or sets (those are reported as not checked).
- **Interactive canvases:** six kinds (function/tangent/secant, Riemann sums,
  2×2 matrices, gradient descent, sorting, graph search). 3D scenes and other
  topics are video-only. Topics listed as "planned" in lib/domains.ts have no
  lab or checker yet and are labelled so in the product.
- **Explanation depth:** lessons offer explain-it-differently modes per scene
  (intuitive, visual, every step, simpler example) and Trace offers four depths;
  a lesson-wide Intuition/Guided/Technical/Expert switch is not built yet.
- **Single process:** the pipeline's queue lives in the web process, which is
  right for one instance. A restart interrupts running steps; they are reported
  and can be re-run.
- **No voice-over:** narration is a caption burned into the video.
- **CPU rendering:** 3D renders on the CPU (Cairo), so expect minutes per 3D
  scene on a small server.
- **Attachments:** inlined into the request, so files are capped at 3.5 MB.
