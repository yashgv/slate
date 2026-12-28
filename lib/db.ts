/**
 * The relational store: accounts, sessions, browser identities, share links,
 * collections, the practice ledger, views and the audit log.
 *
 * SQLite through Node's built-in driver (no native dependency to build): one
 * file next to the lesson folders in DATA_DIR, WAL mode, foreign keys on. One
 * web process on one small machine is exactly SQLite's sweet spot; the schema
 * is plain SQL, so moving to Postgres later is a driver change, not a redesign.
 *
 * Lessons and traces keep their bulky documents (storyboard, code, diagnosis)
 * as JSON files (lib/store.ts, lib/trace/store.ts). What must be queried,
 * joined or enforced (who owns what, who may see it, what was attempted)
 * lives here, with keys, indexes and constraints.
 *
 * Migrations are append-only: each entry runs once, in order, inside a
 * transaction, and is recorded in schema_migrations.
 */
import path from "node:path";
import fs from "node:fs";
import { DATA_DIR } from "./store";

type Row = Record<string, unknown>;
type Statement = {
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...params: unknown[]): Row | undefined;
  all(...params: unknown[]): Row[];
};
type Database = { exec(sql: string): void; prepare(sql: string): Statement; close(): void };

/** Loaded at runtime, not imported: bundlers do not all know the node:sqlite builtin yet. */
function driver(): { DatabaseSync: new (file: string) => Database } {
  const get = (process as any).getBuiltinModule as ((id: string) => any) | undefined;
  const mod = get?.("node:sqlite");
  if (!mod) throw new Error("Slate needs Node.js 22.13 or newer (node:sqlite).");
  return mod;
}

export const MIGRATIONS: { id: number; name: string; sql: string }[] = [
  {
    id: 1,
    name: "accounts, identities, sharing, collections, ledger, audit",
    sql: `
      CREATE TABLE users (
        id            TEXT PRIMARY KEY,
        email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        name          TEXT NOT NULL DEFAULT '',
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL
      );

      -- Only a hash of the session token is stored: a leaked database cannot sign anyone in.
      CREATE TABLE sessions (
        token_hash   TEXT PRIMARY KEY,
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at   TEXT NOT NULL,
        expires_at   TEXT NOT NULL,
        last_seen_at TEXT NOT NULL
      );
      CREATE INDEX sessions_user ON sessions(user_id);
      CREATE INDEX sessions_expiry ON sessions(expires_at);

      -- A browser identity (the slate_owner cookie). Anonymous until a user signs in on
      -- that browser, which links it: the user then owns everything any of their
      -- browsers made, with no copying of lesson files.
      CREATE TABLE owners (
        id         TEXT PRIMARY KEY,
        user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        linked_at  TEXT
      );
      CREATE INDEX owners_user ON owners(user_id);

      -- A capability link to one lesson or trace. Revocable and optionally expiring.
      CREATE TABLE share_links (
        id            TEXT PRIMARY KEY,
        token         TEXT NOT NULL UNIQUE,
        resource_type TEXT NOT NULL CHECK (resource_type IN ('lesson', 'trace', 'collection')),
        resource_id   TEXT NOT NULL,
        owner_id      TEXT NOT NULL,
        mode          TEXT NOT NULL CHECK (mode IN ('unlisted', 'public')),
        created_at    TEXT NOT NULL,
        expires_at    TEXT,
        revoked_at    TEXT,
        views         INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX share_links_resource ON share_links(resource_type, resource_id);
      CREATE INDEX share_links_owner ON share_links(owner_id);

      CREATE TABLE collections (
        id          TEXT PRIMARY KEY,
        owner_id    TEXT NOT NULL,
        name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
        description TEXT NOT NULL DEFAULT '',
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL
      );
      CREATE INDEX collections_owner ON collections(owner_id, updated_at);

      CREATE TABLE collection_items (
        collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
        resource_type TEXT NOT NULL CHECK (resource_type IN ('lesson', 'trace', 'lab')),
        resource_id   TEXT NOT NULL,
        position      INTEGER NOT NULL DEFAULT 0,
        added_at      TEXT NOT NULL,
        PRIMARY KEY (collection_id, resource_type, resource_id)
      );

      -- Every answer a learner gives, from any experience. Progress is computed from
      -- this, never from views: "independent" is false when hints or a reveal were used.
      CREATE TABLE practice_attempts (
        id          TEXT PRIMARY KEY,
        owner_id    TEXT NOT NULL,
        source_type TEXT NOT NULL CHECK (source_type IN ('lesson', 'trace', 'practice', 'lab')),
        source_id   TEXT NOT NULL,
        item_id     TEXT NOT NULL,
        domain      TEXT NOT NULL DEFAULT 'mathematics',
        concept     TEXT NOT NULL DEFAULT '',
        kind        TEXT NOT NULL DEFAULT 'multiple-choice',
        correct     INTEGER NOT NULL CHECK (correct IN (0, 1)),
        independent INTEGER NOT NULL CHECK (independent IN (0, 1)),
        hints       INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT NOT NULL
      );
      CREATE INDEX attempts_owner_time ON practice_attempts(owner_id, created_at);
      CREATE INDEX attempts_owner_concept ON practice_attempts(owner_id, concept);

      -- What someone opened, for "Recently viewed" and "Shared with me".
      CREATE TABLE views (
        owner_id       TEXT NOT NULL,
        resource_type  TEXT NOT NULL,
        resource_id    TEXT NOT NULL,
        share_link_id  TEXT REFERENCES share_links(id) ON DELETE SET NULL,
        title          TEXT NOT NULL DEFAULT '',
        last_viewed_at TEXT NOT NULL,
        PRIMARY KEY (owner_id, resource_type, resource_id)
      );
      CREATE INDEX views_recent ON views(owner_id, last_viewed_at);

      -- Sensitive actions: sign-in, sign-up, sharing, revoking, deletion.
      CREATE TABLE audit_log (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        at            TEXT NOT NULL,
        user_id       TEXT,
        owner_id      TEXT,
        action        TEXT NOT NULL,
        resource_type TEXT,
        resource_id   TEXT,
        detail        TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX audit_time ON audit_log(at);
    `,
  },
  {
    id: 2,
    name: "gallery remixes",
    sql: `
      -- A lesson started from someone else's public (or shared) lesson. Counted on gallery cards.
      CREATE TABLE remixes (
        lesson_id        TEXT PRIMARY KEY,
        source_lesson_id TEXT NOT NULL,
        source_link_id   TEXT REFERENCES share_links(id) ON DELETE SET NULL,
        owner_id         TEXT NOT NULL,
        created_at       TEXT NOT NULL
      );
      CREATE INDEX remixes_source ON remixes(source_lesson_id);
    `,
  },
  {
    id: 3,
    name: "classes and warm-ups",
    sql: `
      CREATE TABLE classes (
        id         TEXT PRIMARY KEY,
        owner_id   TEXT NOT NULL,
        name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
        skill      TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX classes_owner ON classes(owner_id);

      -- One warm-up. join_code is what students type; it is cleared when the warm-up ends.
      CREATE TABLE warmups (
        id            TEXT PRIMARY KEY,
        class_id      TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        join_code     TEXT UNIQUE,
        problem       TEXT NOT NULL,
        retry_problem TEXT NOT NULL,
        skill         TEXT NOT NULL,
        phase         TEXT NOT NULL CHECK (phase IN ('answer', 'reveal', 'retry', 'done')),
        summary       TEXT,
        created_at    TEXT NOT NULL,
        finished_at   TEXT
      );
      CREATE INDEX warmups_class ON warmups(class_id, created_at);

      -- student_key is a hash of the browser's id and the warm-up's id: the same student
      -- has a different key in every warm-up, so no history of a student can be built.
      CREATE TABLE warmup_students (
        warmup_id   TEXT NOT NULL REFERENCES warmups(id) ON DELETE CASCADE,
        student_key TEXT NOT NULL,
        nickname    TEXT NOT NULL,
        joined_at   TEXT NOT NULL,
        PRIMARY KEY (warmup_id, student_key)
      );
      CREATE TABLE warmup_answers (
        warmup_id   TEXT NOT NULL,
        student_key TEXT NOT NULL,
        round       INTEGER NOT NULL CHECK (round IN (1, 2)),
        attempt     TEXT NOT NULL,
        outcome     TEXT NOT NULL,
        updated_at  TEXT NOT NULL,
        PRIMARY KEY (warmup_id, student_key, round),
        FOREIGN KEY (warmup_id, student_key) REFERENCES warmup_students(warmup_id, student_key) ON DELETE CASCADE
      );
    `,
  },
];

let db: Database | null = null;

function migrate(d: Database) {
  d.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)");
  const done = new Set(d.prepare("SELECT id FROM schema_migrations").all().map((r) => Number(r.id)));
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    d.exec("BEGIN IMMEDIATE");
    try {
      d.exec(m.sql);
      d.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)").run(m.id, m.name, now());
      d.exec("COMMIT");
    } catch (e) {
      d.exec("ROLLBACK");
      throw e;
    }
  }
}

/** Whether something has opened the database yet (housekeeping must not open it just to look). */
export function dbOpen(): boolean {
  return db !== null;
}

/** The database, opened and migrated on first use. DB_FILE=":memory:" for tests. */
export function getDb(): Database {
  if (db) return db;
  const file = process.env.DB_FILE || path.join(DATA_DIR, "slate.db");
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  // node:sqlite announces itself as experimental once per process; the API used here is stable in practice.
  const d = new (driver().DatabaseSync)(file);
  d.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000; PRAGMA synchronous = NORMAL;");
  migrate(d);
  db = d;
  return d;
}

/** Tests: drop the connection so the next getDb() opens a fresh database. */
export function resetDb() {
  db?.close();
  db = null;
}

export function now() {
  return new Date().toISOString();
}

export function tx<T>(fn: (d: Database) => T): T {
  const d = getDb();
  d.exec("BEGIN IMMEDIATE");
  try {
    const out = fn(d);
    d.exec("COMMIT");
    return out;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

export function audit(action: string, who: { userId?: string | null; ownerId?: string | null }, resource?: { type: string; id: string }, detail = "") {
  try {
    getDb()
      .prepare("INSERT INTO audit_log (at, user_id, owner_id, action, resource_type, resource_id, detail) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(now(), who.userId ?? null, who.ownerId ?? null, action, resource?.type ?? null, resource?.id ?? null, detail.slice(0, 500));
  } catch {
    // The audit log must never break the action it records.
  }
}
