"use client";

import * as React from "react";
import katex from "katex";
import { cn } from "@/lib/utils";

/**
 * KaTeX, rendered to a string once per formula. A formula KaTeX cannot read
 * is shown as its source in monospace rather than as an error: the Math
 * Checks view is where problems are reported, not the middle of a sentence.
 */
export function Tex({ children, display = false, className }: { children: string; display?: boolean; className?: string }) {
  const html = React.useMemo(() => {
    try {
      return katex.renderToString(children, {
        displayMode: display,
        throwOnError: true,
        strict: "ignore",
        trust: false,
        output: "htmlAndMathml",
      });
    } catch {
      return null;
    }
  }, [children, display]);

  if (html == null) {
    return <code className={cn("rounded bg-secondary/60 px-1 font-mono text-[0.85em]", className)}>{children}</code>;
  }
  return (
    <span
      className={cn(display ? "block overflow-x-auto overflow-y-hidden py-1 scroll-thin" : "inline", className)}
      // KaTeX output with trust: false: no raw HTML from the formula gets through.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** Prose with inline maths in $...$ (and display maths in $$...$$). */
export function MathText({ children, className }: { children: string; className?: string }) {
  const parts = React.useMemo(() => {
    const out: { tex: boolean; display: boolean; text: string }[] = [];
    const re = /\$\$([^$]+)\$\$|\$([^$\n]+)\$/g;
    let last = 0;
    for (const m of children.matchAll(re)) {
      if (m.index! > last) out.push({ tex: false, display: false, text: children.slice(last, m.index) });
      out.push({ tex: true, display: Boolean(m[1]), text: (m[1] ?? m[2]).trim() });
      last = m.index! + m[0].length;
    }
    if (last < children.length) out.push({ tex: false, display: false, text: children.slice(last) });
    return out;
  }, [children]);

  return (
    <span className={className}>
      {parts.map((p, i) =>
        p.tex ? <Tex key={i} display={p.display}>{p.text}</Tex> : <React.Fragment key={i}>{p.text}</React.Fragment>,
      )}
    </span>
  );
}
