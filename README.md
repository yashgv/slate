# Kinema

**Ideas, in motion.** Describe an idea, shape the storyboard, get a cinematic
Manim-animated explainer as an MP4.

Every model call goes to a **free OpenRouter endpoint**, so there's no paid API.

```
prompt + files ──▶ PLAN (vision model) ──▶ you edit the storyboard
                                                   │
                                                   ▼
                                  CODE (coder model + motionkit) ──▶ RENDER (Manim)
                                                   ▲                        │
                                                   └──── repair (≤ 2×) ◀────┘
```

---

## What makes the videos look good

Free coder models are good at *calling* an API and bad at *inventing* polish.
Kinema leans on that in three layers:

1. **A motion-first storyboard.** The planner directs *beats* rather than slides.
   Each scene is built around one moving `visual`, and every beat has a `detail`
   that says what moves, where to, and why. Beat verbs such as `Trace`, `Track`,
   `Morph`, `Highlight` and `Focus` push it toward continuous motion instead of
   "fade in a label".
2. **[`renderer/motionkit.py`](renderer/motionkit.py)**: a tested house-style
   toolkit shipped next to every generated script. One call each gives:
   - a painted backdrop (soft centre light + vignette, drawn into the camera buffer at no per-frame cost)
   - `title_card` that glides up into a persistent `header`
   - `caption` lower-thirds that cross-fade
   - `trace` (a curve drawn with a glowing dot riding its tip)
   - `morph` (TransformMatchingTex/Shapes)
   - `highlight` and `sweep` (light racing along an outline), `glow` and `GlowDot`
   - `focus`/`unfocus` camera push-ins
   - `outro` end cards
   - `tex()`, colour-coded maths that falls back instead of crashing on
     `tex_to_color_map` splits
   - an automatic fade-out, so scenes cut together seamlessly

   `Studio3DScene` gives 3D scenes the same features, with the text pinned to the screen.
3. **A coder prompt with a worked exemplar.** It contains the toolkit API,
   motion-design rules and one complete scene at the quality bar, and it is
   checked byte-for-byte against a file that renders. Models imitate an example
   far more reliably than they follow advice.

Each preset (Kinema, 3Blue1Brown, Neon, Chalkboard, Minimal, Paper) fixes the
background and palette, and the planner assigns each colour a single meaning for
the whole video.

---

## Which free models, and why

| Stage | Chain | Why this lead model |
|---|---|---|
| **Plan** | `qwen/qwen3.8-27b:free` → `dots-studio/dots-3-note-preview:free` → `google/gemma-4-31b-it:free` → `google/gemma-4-26b-a4b-it:free` | Native **vision** *and* `json_schema` structured output, fast enough to use interactively. Every fallback has vision. |
| **Code** | `nvidia/nemotron-3-ultra-550b-a55b:free` → `poolside/laguna-s-2.1:free` → `qwen/qwen3.8-27b:free` → `cohere/north-mini-code:free` | Manim is a wide API; large coding-tuned models get constructors and signatures right. |
| **Repair** | `nvidia/nemotron-3-ultra-550b-a55b:free` → `poolside/laguna-s-2.1:free` → `nvidia/nemotron-3-super-120b-a12b:free` | Reading a traceback is reasoning, not autocomplete. |

Each chain falls through on a 429, a cold start or an empty completion. The
registry is in [lib/models.ts](lib/models.ts); override any chain with
`OPENROUTER_PLAN_MODELS` / `OPENROUTER_CODE_MODELS` / `OPENROUTER_FIX_MODELS`.

Free endpoints drift, so the client compensates:
- `json_schema` is sent only to models that support it.
- Replies are cleaned: `<think>` preambles stripped, fences unwrapped, balanced-brace extraction.
- `coercePlan` in [lib/schema.ts](lib/schema.ts) repairs predictable schema slips before Zod validates.

---

## Setup

### 1. The web app

```bash
npm install
cp .env.example .env.local     # add OPENROUTER_API_KEY from https://openrouter.ai/keys
npm run dev                    # http://localhost:3000
```

Planning and editing work with only `OPENROUTER_API_KEY` set. Rendering needs the
Python service below.

### 2. The renderer

Vercel can't run Manim, so the renderer is a separate container built on
`manimcommunity/manim:v0.21.0` (manim, cairo, pango, TeX Live).

```bash
cd renderer
docker build -t kinema-renderer .
docker run --rm -p 8000:8000 -e RENDERER_TOKEN=change-me -e PUBLIC_URL=http://localhost:8000 kinema-renderer
```

Then in `.env.local`:

```
RENDERER_URL=http://localhost:8000
RENDERER_TOKEN=change-me
```

Check it with `curl localhost:8000/health`. `railway.json` and `render.yaml` are
included for hosting; give it at least 2 GB of RAM.

### 3. Storage (optional)

Set `BLOB_READ_WRITE_TOKEN` **on the renderer** to upload the MP4, PNGs and `.py`
to Vercel Blob. Without it, the renderer serves files from `/files/{job}/…`
(set `PUBLIC_URL` so those URLs are absolute).

---

## How a render runs

1. `POST /api/render` forwards the code. The service runs the AST guard
   synchronously and returns `422` on failure; the page treats that as a render
   error and repairs it.
2. The job writes `scene.py`, copies in `motionkit.py`, and writes a `manim.cfg`
   with the true frame size for the aspect ratio: 14.2×8 for 16:9, 8×14.2 for
   9:16, 10×10 for 1:1. Without this, Manim keeps a 14.2-wide frame and vertical
   videos come out as a thin band.
3. **Check.** Every scene is dry-run **in its own process, in parallel**, at
   192×108 and 6 fps (~5× faster than full size, same code paths). One crash
   never hides another, so a failed job reports every broken scene at once and a
   single repair can fix them all. Before this, each repair only saw the first
   error, which caused repeated check → repair → check loops.
4. **Render.** Scenes that passed render in parallel (`RENDER_CONCURRENCY`,
   default 3). Each has its own media dir, which reuses the LaTeX cache from its
   check. Clips are joined with ffmpeg, and the last frame of each scene is saved
   as a PNG.
5. **Repair.** The browser polls `GET /api/render?jobId=…` every 2 s. On failure
   it asks for a **per-scene repair**. Only the broken scene classes go out, each
   with its own cleaned error and targeted hints for known Manim traps, in
   parallel, and the fixed classes are spliced back. A round takes ~20 s instead
   of minutes for a whole-file rewrite.
   - Up to **3** rounds. The final attempt is **lenient**: scenes that still crash
     are skipped and listed, so you get a video whenever any scene works.
   - Replies are validated before they're accepted: prose instead of code,
     missing scenes, or an unchanged class all count as that model failing, and
     the next model is tried.
   - A repair that breaks the file is dropped; the last code that ran is kept.
   - A scene that runs too long is aborted with Python's faulthandler, so its
     error names the source line it was stuck on rather than just "timed out".
   - Every model call has a timeout and the whole chain a time budget. When the
     repair models are rate-limited, the coder models act as overflow. If none
     answer, the page renders the scenes that already work.

`motionkit` also absorbs the most common crashes outright:
- a bare mobject passed to `self.play` is shown with `FadeIn`
- `focus()` accepts a point as well as a mobject
- `GrowArrow` works on `Arrow3D`
- `self.camera.frame` works in 3D scenes, driving the 3D camera's zoom and pan

The code route also rewrites plain `Scene`/`ThreeDScene` bases to the toolkit's.

---

## Safety model

Generated code is executed, so the guard is layered:

| Layer | What it does |
|---|---|
| **AST allowlist** ([renderer/sandbox.py](renderer/sandbox.py)) | Only `manim` / `numpy` / `math` / `motionkit` imports. It rejects `eval`/`exec`/`open`/`__import__`/`getattr`/…, dunder escapes, and asset loaders (`ImageMobject`, `SVGMobject`, `add_sound`). `motionkit` imports only manim/numpy/math and pins its exports with `__all__`. |
| **Throwaway cwd** | Each job renders in a fresh temp dir with `HOME`/`TMPDIR` inside it. |
| **Clean env** | The child process gets a hand-built environment; no tokens leak into a render. |
| **Timeouts** | 75 s per scene check, 180 s per scene render, 900 s per job; each model call 75–150 s, capped by a per-chain budget. |
| **Non-root** | The container runs as `manimuser`. |
| **Caps** | 200 KB of source, 12 scenes. |

Run the container with `--network none` to cut network access entirely (not
compatible with Vercel Blob uploads from the same container).

---

## Layout

```
app/
  page.tsx               three-step workspace, owns all state
  api/plan/route.ts      brief + attachments -> Plan JSON (preset colours enforced)
  api/code/route.ts      Plan -> Manim .py, and the repair pass
  api/render/route.ts    proxy to the Python service
components/
  InputPanel.tsx         prompt, examples, attachments, look / aspect / quality / length
  PlanEditor.tsx         title, story, palette, scene timeline + scene list
  SceneCard.tsx          goal, core visual, caption, objects, beats
  OutputPanel.tsx        player, key frames, source, progress, errors
  Logo.tsx, PanelHeader.tsx, ui/
lib/
  presets.ts             the six looks (background + palette + mood)
  prompts.ts             planner / coder / repair prompts, toolkit API, exemplar
  schema.ts              Zod plan schema, JSON Schema, coercion
  models.ts, openrouter.ts
renderer/
  main.py                FastAPI: /render, /jobs/{id}, /files, /health
  motionkit.py           the animation toolkit shipped with every script
  sandbox.py             AST allowlist guard
  Dockerfile
```

---

## Known limits

- **OpenRouter's free tier allows 50 requests a day per key** (1,000 after adding $10 of
  credits). One video uses roughly 5–20 requests (plan, code, fallbacks, repair rounds),
  so the free cap covers only a few videos a day. When it runs out, the app says so
  and shows the reset time.
- Jobs live in the renderer's memory for an hour, with no queue or DB. Fine for one user.
- There's no voice-over. The narration line is shown on screen as a caption.
- Manim is slow: a 30 s preview typically takes 1–3 minutes, and 1080p60 takes several times that.
- Attachments are inlined into the request, so files are capped at 3.5 MB.
