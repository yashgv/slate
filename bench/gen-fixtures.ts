/**
 * Compile bench/plans.ts with the trusted templates into renderer fixtures
 * (bench/fixtures/template_<name>.py), so the real renderer can check and
 * render exactly what the pipeline would send it.
 *
 *   npx vite-node bench/gen-fixtures.ts
 */
import fs from "node:fs";
import path from "node:path";
import { RenderOptions } from "../lib/schema";
import { compileScene, templateFor, templateHeader } from "../lib/templates";
import { PLANS } from "./plans";

const options = RenderOptions.parse({ preset: "slate", level: "undergrad", space: "auto", approach: "intuition" });
// Run from the repo root (as the usage line says).
const out = path.join(process.cwd(), "bench", "fixtures");

for (const [name, plan] of Object.entries(PLANS)) {
  const blocks = plan.scenes.map((s) => {
    const compiled = compileScene(plan, s, options);
    if (!compiled) throw new Error(name + " scene " + s.id + " is not templatable: " + JSON.stringify(templateFor(s)));
    return compiled.code;
  });
  const file = path.join(out, "template_" + name + ".py");
  fs.writeFileSync(file, templateHeader(plan) + blocks.join(""));
  console.log("wrote", path.relative(process.cwd(), file), "(" + plan.scenes.map((s) => templateFor(s).kind).join(", ") + ")");
}
