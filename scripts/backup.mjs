// Backup of Slate's data: a consistent copy of slate.db (VACUUM INTO, safe while the app runs)
// plus a tar of the lesson and trace folders. Keeps the newest KEEP backups.
//
//   docker compose exec web node scripts/backup.mjs            # inside the container
//   DATA_DIR=./.data BACKUP_DIR=./backups node scripts/backup.mjs
//
// Restore: stop the app, copy slate-<stamp>.db to DATA_DIR/slate.db, untar the
// files archive into DATA_DIR, start the app (docs/operations.md).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve(process.env.DATA_DIR || "/data");
const OUT = path.resolve(process.env.BACKUP_DIR || path.join(DATA_DIR, "backups"));
const KEEP = Number(process.env.KEEP || 7);
const stamp = new Date().toISOString().replace(/[:.]/g, "-");

fs.mkdirSync(OUT, { recursive: true });
const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
const dbFile = path.join(DATA_DIR, "slate.db");
if (fs.existsSync(dbFile)) {
  const db = new DatabaseSync(dbFile);
  const target = path.join(OUT, `slate-${stamp}.db`);
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  db.close();
  console.log("database ->", target);
}
const dirs = ["lessons", "traces"].filter((d) => fs.existsSync(path.join(DATA_DIR, d)));
if (dirs.length) {
  const archive = path.join(OUT, `files-${stamp}.tar.gz`);
  // Relative paths from inside DATA_DIR: GNU tar reads "C:" in an absolute Windows path as a remote host.
  execFileSync("tar", ["-czf", path.relative(DATA_DIR, archive), ...dirs], { cwd: DATA_DIR });
  console.log("files ->", archive);
}
for (const prefix of ["slate-", "files-"]) {
  const old = fs.readdirSync(OUT).filter((f) => f.startsWith(prefix)).sort().reverse().slice(KEEP);
  for (const f of old) fs.rmSync(path.join(OUT, f));
}
