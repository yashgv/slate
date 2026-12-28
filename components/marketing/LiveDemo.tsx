"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { InteractiveCanvas } from "@/components/studio/InteractiveCanvas";
import type { SimState } from "@/components/lab/SimCanvas";
import { labById } from "@/lib/labs";
import { cn } from "@/lib/utils";

const COLORS = ["#41C9D9", "#F5B44A", "#F2808A", "#3DD5B5"];
const PICKS = ["descent", "sorting", "tangent"] as const;

/**
 * The hero's demonstration: real labs, running in the visitor's browser with
 * the same code as the app. Nothing here is a recording or a mock-up.
 */
export function LiveDemo() {
  const [pick, setPick] = React.useState<(typeof PICKS)[number]>("descent");
  const [state, setState] = React.useState<SimState | null>(null);
  const lab = labById(pick)!;
  return (
    <div className="rounded-3xl bg-card p-3 elev-2 sm:p-4">
      <div className="flex flex-wrap items-center gap-1.5 px-1 pb-3" role="tablist" aria-label="Demonstration">
        {PICKS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={pick === id}
            onClick={() => setPick(id)}
            className={cn("rounded-full px-3 py-1 text-xs font-medium transition-colors", pick === id ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {labById(id)!.title}
          </button>
        ))}
      </div>
      <InteractiveCanvas key={pick} spec={lab.spec} colors={COLORS} background="#0f141a" onState={setState} />
      <div className="mt-3 rounded-xl bg-secondary/70 px-3.5 py-3 text-sm leading-relaxed" aria-live="polite">
        <p className="font-medium">{lab.question}</p>
        <p className="mt-1 text-muted-foreground">{state?.why ?? lab.insight}</p>
        <Link href={"/app/lab/" + lab.id} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary underline decoration-brand decoration-2 underline-offset-4 hover:decoration-current">
          Open the full lab <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
