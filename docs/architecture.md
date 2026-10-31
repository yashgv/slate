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

A scene a template covers compiles with no model call; others are generated,
then sandboxed, checked and repaired (`lib/pipeline.ts`, `renderer/`).
Rendering is asynchronous (the page polls job state), previews and final
quality are separate, and scenes are cached by content hash in the renderer.

## Verification boundaries

- **Trace** (`lib/trace/`) is the authority on worked maths: exact polynomial
  identity, exact arithmetic, or agreement at sampled points, always labelled
  as which. A model may transcribe messy input; its reading is re-checked and
  marked `requires_review`.
- **Labs and templates** compute every number they show from the spec.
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
