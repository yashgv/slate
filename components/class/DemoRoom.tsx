"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Board } from "@/components/class/Board";
import { answered, closeup, NEXT_PHASE, pickProblem, skillOf, suggestNext, summarise, checkProblem, type BoardState, type Phase } from "@/lib/class/model";
import { sampleClass } from "@/lib/class/simulate";
import { possibleMistakes } from "@/lib/trace/engine";
import { trackEvent } from "@/lib/client";

/** How long the pretend class takes to answer. */
const ROUND_MS = 7000;

/**
 * The whole routine with a pretend class, in the browser. Only the students
 * are made up: the grouping, pictures and suggestion are the code a real
 * class gets.
 */
export function DemoRoom({ problem, embedded }: { problem: string; embedded?: boolean }) {
  const [phase, setPhase] = React.useState<Phase>("answer");
  const [progress, setProgress] = React.useState(0);
  const [run, setRun] = React.useState(0);
  const box = React.useRef<HTMLDivElement>(null);

  const setup = React.useMemo(() => {
    const skill = skillOf(problem) ?? "linear-equation";
    const retryProblem = pickProblem(skill, 29, { mistake: possibleMistakes(problem)[0]?.id, avoid: [problem] });
    const students = sampleClass(problem, retryProblem);
    const summary = summarise(students);
    const latex = (p: string) => { const c = checkProblem(p); return c.ok ? c.latex : p; };
    return {
      retryProblem, students, summary, latex: latex(problem), retryLatex: latex(retryProblem),
      closeups: Object.fromEntries(summary.first.filter((g) => g.kind !== "unsure" && g.kind !== "review").map((g) => [g.key, closeup(problem, students.find((s) => s.first!.key === g.key)!.firstAttempt)])),
      next: suggestNext(skill, [{ problem, retryProblem, skill, summary }], 41),
    };
  }, [problem]);

  // Answers arrive over a few seconds, once the board is on screen.
  React.useEffect(() => {
    if (phase !== "answer" && phase !== "retry") return;
    setProgress(0);
    let timer: ReturnType<typeof setInterval> | undefined;
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || timer) return;
      const t0 = Date.now();
      timer = setInterval(() => {
        const p = Math.min(1, (Date.now() - t0) / ROUND_MS);
        setProgress(p);
        if (p >= 1) clearInterval(timer);
      }, 150);
    }, { threshold: 0.25 });
    if (box.current) seen.observe(box.current);
    return () => {
      seen.disconnect();
      clearInterval(timer);
    };
  }, [phase, run]);

  const next = React.useCallback(() => {
    setPhase((p) => {
      const to = NEXT_PHASE[p] ?? p;
      trackEvent("class_demo", { step: to });
      return to;
    });
  }, []);

  const arrived = setup.students.filter((s) => s.at <= progress).length;
  const state: BoardState = {
    phase, problem, latex: setup.latex, retryProblem: setup.retryProblem, retryLatex: setup.retryLatex, code: null, joined: setup.students.length,
    answered: phase === "answer" || phase === "retry" ? arrived : answered(setup.summary.second),
    first: phase === "answer" ? null : setup.summary.first, second: phase === "retry" || phase === "done" ? setup.summary.second : null,
    changes: phase === "done" ? setup.summary.changes : [], closeups: setup.closeups, next: phase === "done" ? setup.next : null,
  };
  return (
    <div ref={box}>
      <Board
        state={state} title="Year 9 maths" joinBase={null} onNext={next} embedded={embedded} sample
        exit={embedded ? undefined : { href: "/app/teach", label: "My classes" }}
        finale={<>
          <Button asChild variant="brand" size="lg"><Link href="/app/teach">Try it with your class <ArrowRight className="h-4 w-4" /></Link></Button>
          <Button variant="outline" size="lg" onClick={() => { setPhase("answer"); setRun((r) => r + 1); }}><RotateCcw className="h-4 w-4" /> Play again</Button>
        </>}
      />
    </div>
  );
}
