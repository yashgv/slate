# Slate architecture

Slate turns ideas into visual explanations that can be watched (Motion),
changed (Lab), checked (Trace) and practised (Practice). This document records
how the parts fit and why, and lists plainly what is not built.

## Shape

```
browser ──► Next.js (web container) ─────────────► renderer container (FastAPI + Manim)
            │  pages, API, auth, sharing            internal network only, no internet,
            │  lesson pipeline + job queue          AST-checked code, rlimits, non-root
            │  Trace engine (deterministic)
            │  classifier, labs, simulations
            ├─ DATA_DIR/slate.db      SQLite: accounts, sessions, identities, share links,
            │                         collections, practice ledger, views, audit log
            └─ DATA_DIR/lessons, traces   JSON documents + videos (served only to owners
                                          or live share links)
```

Two containers on one small machine (`docker-compose.yml`). No microservices
beyond the renderer, which must be separate because it executes code.

## Classroom

Teachers poll `/api/warmups/<id>` every 1.5 s while a round is open; students poll
`/api/join/<code>` every 2 to 3 s and stop when their screen is off. Polling, not
WebSockets: thirty students are about a dozen small SQLite reads a second, and it
survives school networks that block sockets. Phase changes carry the phase the
teacher was looking at, so a double click cannot skip one. Tables: `classes`,
`warmups` (its `summary` outlives the answers), `warmup_students`, `warmup_answers`.

## Brand

- **One idea** ([Dot.tsx](../components/Dot.tsx)): a right answer is a whole dot; a mistake is the same
  dot, cut and slipped by one step. Half a dot is unfinished, a ring is "not sure". The slipped dot is
  also an S, so it is the [logo](../components/Logo.tsx). Shape carries the meaning; colour only repeats it.
- **Colour** ([globals.css](../app/globals.css)): slate ink and one yellow. Yellow is a field
  (`.field`, slate in dark) or a highlight (`.on-brand`), never text on white. Green and red mean right
  and wrong and nothing else. `tests/brand.test.ts` checks every text pair for 4.5:1.
- **Type**: Gabarito for headings and numbers, Atkinson Hyperlegible for reading.
- **Not used**: gradients, glows, shadows. Squared paper appears only under maths someone writes.

## Decisions

| Decision | Why | Revisit when |
|---|---|---|
| **SQLite, not Postgres** | One web process on a ~1 GB free-tier instance. SQLite (Node's built-in driver, no native build) gives foreign keys, indexes, transactions and migrations with zero extra memory. The SQL is portable. | More than one web process, or concurrent writers across machines. |
| **In-process job queue, not Redis/Celery** | The pipeline already queues, cancels, caps concurrency and resumes interrupted runs after a restart (`lesson.run`). One machine has one queue. | A second web or render machine. |
| **Local disk, not object storage** | Videos are streamed with range support by an ownership-checked route; nothing is reachable by a guessable URL. | Multi-machine, or storage beyond the disk cap (`MAX_STORAGE_MB`). |
| **Lesson documents stay JSON files** | The storyboard, code and diagnostics are one document, read and written whole. What must be queried or enforced (ownership links, sharing, attempts, collections) is relational. | Cross-lesson queries become a product need. |
| **Deterministic classifier for Explore** | Free, instant, explainable (the UI shows the matched words), and never spends model quota. The planner receives its reading. | Requests it misreads often enough to matter. |
| **One computation, drawn twice** | `lib/sim.ts` and `lib/interactive.ts` are called by the browser canvas, the Manim template (which embeds their output) and the tests, so the video and the lab cannot disagree. | Never: new kinds follow the same rule. |

## The scene specification

`lib/schema.ts` (versioned, `SCHEMA_VERSION`) is the intermediate
representation: plan → scenes → objects, beats, derivation steps and an
optional `interactive` model. The interactive model is the shared parameter
model: `function | riemann | matrix | descent | sort | search`. It drives

- the browser canvas (`components/studio/InteractiveCanvas.tsx`, `components/lab/SimCanvas.tsx`),
- the trusted Manim template for the scene (`lib/templates.ts`),
- validation and Math Checks (`lib/interactive.ts`, `lib/math/checks.ts`),
- prediction questions with computed answer keys (`lib/predict.ts`).

A scene about real things carries a `picture` instead: a kind from `PICTURE_KINDS`
(`lib/schema.ts`) plus its numbers or facts. `lib/pictures.ts` validates it and names
the drawing module; `renderer/picturekit.py` draws number problems, `renderer/atlas.py`
the shapes explanations take across school subjects, `renderer/diagrams.py` cutaway
drawings whose wording is fixed. A test compares the values both sides compute. A
picture that cannot be drawn is removed with a warning, and the scene goes the ordinary way.

Between the model's reply and the storyboard, `lib/pictures.ts` also decides what stays:
`plainlyAsksFor` knows requests with an exact picture, `wantedKinds` reads the kind of
picture from the request's words, `missesPicture` triggers one short question for that
picture alone (`askForPicture` in `lib/planner.ts`), and `strengthen` puts it first and
removes padding. These rules are narrow on purpose: a wrong match puts the wrong picture first.
`strays` refuses a picture with fixed content (a pond, a circuit, the pile-and-spark of
`causes`) unless the request is about it. When nothing left can be drawn (`lacksPicture`),
`askForAnyPicture` asks once more for one or two pictures and `carries` decides whether
they are good enough to be the lesson; if not, the storyboard goes on as it was.

To add a drawing, put a 100×100 SVG in `renderer/art/` and its name in `PROP_NAMES`.
To add a kind, add it to `PICTURE_KINDS`, `lib/pictures.ts`, a drawing module, the guide
in `lib/prompts.ts` and `renderer/test_pictures.py`.

A scene a picture or template covers compiles with no model call; others are generated,
then sandboxed, checked and repaired (`lib/pipeline.ts`, `renderer/`).
Rendering is asynchronous (the page polls job state), previews and final
quality are separate, and scenes are cached by content hash in the renderer.

## Verification boundaries

- **Trace** (`lib/trace/`) is the authority on worked maths: exact polynomial
  identity, exact arithmetic, or agreement at sampled points, always labelled
  as which. A model may transcribe messy input; its reading is re-checked and
  marked `requires_review`.
- **Labs, templates and pictures** compute every number they show from the spec.
  Facts a model supplies for a picture (dates, amounts, what a layer or an arrow says)
  are not checked, and Math Checks says so.
- **Lessons** have their formulas and derivation steps checked numerically;
  prose is not checked and is not presented as verified.
- **Explore** says when a topic has no lab or checker.

## Data model (slate.db)

| Table | Holds | Notes |
|---|---|---|
| `users` | email (unique, case-insensitive), scrypt hash, name | |
| `sessions` | SHA-256 of the session token, expiry | sliding 30 days; all ended on password change |
| `owners` | browser identities, optionally linked to a user | a user owns everything any linked browser made |
| `share_links` | token, resource, mode, expiry, revocation, views | one row per link; revoke one without the others |
| `collections`, `collection_items` | ordered groups of lessons, traces, labs | items cascade on delete |
| `practice_attempts` | every answer: source, concept, correct, independent, hints | progress is computed from this only |
| `views` | last opened, via which share link | "Recently viewed", "Shared with me" |
| `audit_log` | sign-in/up/out, failures, sharing, revocation, deletion | never holds content |

Migrations are append-only entries in `lib/db.ts`, applied once in a transaction.

## Security summary

Optional accounts (scrypt, hashed session tokens, HttpOnly SameSite=Lax
cookies), ownership checks on every resource (unknown and private both 404),
capability share links, CSRF refusal of cross-site writes in middleware,
per-request nonce-based Content Security Policy, HSTS in production, rate
limits on sign-in, generation and writes, an audit log, and the renderer's
sandbox (README, "Safety model").

## Not built yet

Said here so nothing in the product implies otherwise.

- **Classroom:** photos of handwritten work (it would send students' handwriting to a
  model provider, which needs a school's agreement first); quadratic and simultaneous
  equations; mixed numbers and sums of three or more fractions; several teachers on one class.

- A lesson-wide **Intuition / Guided / Technical / Expert** switch. Lessons
  have per-scene "explain it differently" modes and Trace has four depths.
- **Learning from uploaded notes** into concept maps with source links.
  Attachments inform a lesson's plan, but generated content is not yet linked
  back to passages of the source.
- A navigable **concept map**. Labs list connected ideas with the reason for
  each connection; there is no graph view.
- **Narration audio** and caption editing beyond the storyboard's narration line.
- Labs for the "planned" topics in `lib/domains.ts` (neural networks,
  probability, circuits, data pipelines and others).
- **Browser end-to-end tests.** `scripts/smoke.sh` exercises the HTTP journeys
  (accounts, ownership, sharing, revocation, CSRF, collections, practice) and
  vitest covers the libraries; there is no Playwright suite.
- External **error monitoring**. Logs are structured JSON on stdout
  (`lib/log.ts`) and `/api/metrics` reports pipeline metrics.
