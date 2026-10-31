"use client";

import { HelpCircle } from "lucide-react";
import { Tex } from "@/components/math/Tex";
import type { MathCheck } from "@/lib/math/checks";
import type { Plan, Scene } from "@/lib/schema";
import { CheckIcon, worst } from "./CheckBadge";

const GLYPH: Record<string, string> = { start: "", equals: "=", limit: "\\to", approx: "\\approx", implies: "\\Rightarrow", define: ":=" };

/** The current scene's argument, step by step, with each step's check beside it. */
export function DerivationPanel({
  plan,
  scene,
  index,
  checks,
  onLost,
}: {
  plan: Plan;
  scene: Scene;
  index: number;
  checks: MathCheck[];
  onLost?: (question: string) => void;
}) {
  const mine = checks.filter((c) => c.sceneId === scene.id);
  const statusFor = (latex: string, kinds: MathCheck["kind"][]) =>
    worst(mine.filter((c) => kinds.includes(c.kind) && c.latex === latex).map((c) => c.status));
  const steps = scene.derivation;
  const loose = scene.equations.filter((e) => !steps.some((s) => s.latex.replace(/\s+/g, "") === e.replace(/\s+/g, "")));

  return (
    <div className="space-y-4">
      <header>
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          Scene {index + 1} of {plan.scenes.length}
        </p>
        <h3 className="mt-1 font-display text-lg font-medium leading-snug">{scene.title || scene.goal}</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{scene.goal}</p>
      </header>

      {steps.length > 0 && (
        <ol className="tex-left space-y-0.5" aria-label="Derivation">
          {steps.map((s, i) => {
            const status = i === 0 ? null : statusFor(s.latex, ["derivation"]);
            const continued = /^\s*=/.test(s.latex);
            return (
              <li key={i} className="group rounded-lg px-2 py-1.5 hover:bg-secondary/40">
                <div className="flex items-center gap-2">
                  <span className="figure w-4 shrink-0 text-[10px] text-muted-foreground">{i + 1}</span>
                  <span className="w-5 shrink-0 text-center text-muted-foreground" aria-hidden="true">
                    {i > 0 && !continued && GLYPH[s.relation] ? <Tex>{GLYPH[s.relation]}</Tex> : null}
                  </span>
                  <div className="min-w-0 flex-1 text-[15px]">
                    <Tex display>{s.latex}</Tex>
                  </div>
                  {status && <CheckIcon status={status} />}
                </div>
                {(s.why || (onLost && i > 0)) && (
                  <div className="flex items-center gap-2 pl-[2.75rem]">
                    {s.why && <p className="text-[11px] italic text-muted-foreground">{s.why}</p>}
                    {onLost && i > 0 && (
                      <button
                        type="button"
                        onClick={() => onLost("I don't follow this step: " + s.latex + (s.why ? " (" + s.why + ")" : ""))}
                        className="ml-auto flex shrink-0 items-center gap-1 rounded px-1 text-[11px] text-muted-foreground transition-opacity hover:text-foreground focus-visible:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                      >
                        <HelpCircle className="h-3 w-3" /> Lost here
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {loose.length > 0 && (
        <div>
          {steps.length > 0 && <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Also shown</p>}
          <ul className="tex-left space-y-0.5">
            {loose.map((e) => {
              const status = statusFor(e, ["algebra"]);
              return (
                <li key={e} className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-secondary/40">
                  <div className="min-w-0 flex-1 text-[15px]">
                    <Tex display>{e}</Tex>
                  </div>
                  {status && <CheckIcon status={status} />}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {!steps.length && !loose.length && <p className="text-sm text-muted-foreground">This scene works without formulas: it is all picture.</p>}

      {scene.narration && (
        <p className="border-l-2 border-primary/40 pl-3 text-sm italic leading-relaxed text-muted-foreground">&ldquo;{scene.narration}&rdquo;</p>
      )}

      {plan.notation.length > 0 && (
        <div>
          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Notation</p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {plan.notation.map((n) => (
              <li key={n.symbol} className="flex items-center gap-1.5 text-xs">
                <span className="h-2 w-2 rounded-full" style={{ background: n.color }} aria-hidden="true" />
                <Tex>{n.symbol}</Tex>
                <span className="text-muted-foreground">{n.meaning}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
