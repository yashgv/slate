"use client";

/**
 * Where a student writes their working: one step per line, each shown as
 * maths as they type, with a maths keypad so nobody has to hunt for ^ on a
 * phone. On touch screens the pad replaces the phone's keyboard; "ABC" brings
 * the phone's own back.
 */
import * as React from "react";
import { ChevronLeft, ChevronRight, CornerDownLeft, Delete, Keyboard, Plus, X } from "lucide-react";
import { Tex } from "@/components/math/Tex";
import { toLatex } from "@/lib/math/symbolic";
import { applyClarification } from "@/lib/trace/clarify";
import { read } from "@/lib/trace/exact";
import { Ambiguous } from "@/lib/trace/input";
import { cn } from "@/lib/utils";

type Reading = { latex: string } | { ask: Ambiguous } | { problem: true } | null;

/** A line of working as Slate reads it. */
export function readLine(raw: string): Reading {
  if (!raw.trim()) return null;
  try {
    return { latex: raw.split("=").map((s) => (s.trim() ? toLatex(read(s)) : "")).join(" = ") };
  } catch (e) {
    return e instanceof Ambiguous ? { ask: e } : { problem: true };
  }
}

type Key = { show: React.ReactNode; put: string; say: string; back?: number };
const k = (put: string, say = put, show: React.ReactNode = put, back = 0): Key => ({ put, say, show, back });
const sup = (base: string, up: string) => <span>{base}<sup>{up}</sup></span>;

/** The keys a problem needs, and no others. */
function layout(problem: string): { extra: Key[]; rows: Key[][] } {
  const calculus = /differentiate|derivative/i.test(problem);
  const v = problem.replace(/[A-Za-z]{2,}/g, " ").match(/[a-z]/i)?.[0] ?? null;
  const op = [k("+", "plus"), k("-", "minus", "−"), k("×", "times"), k("/", "over, for a fraction", <span className="text-sm">a⁄b</span>)];
  const left: Key[] = v ? [k(v), k("^2", "squared", sup(v, "2")), k("^", "to the power of", sup(v, "n")), k("=", "equals")] : [k("÷", "divided by"), k("=", "equals"), k("(", "open bracket"), k(")", "close bracket")];
  const digits = [["7", "8", "9"], ["4", "5", "6"], ["1", "2", "3"]].map((r) => r.map((d) => k(d)));
  const last = v ? [k("(", "open bracket"), k("0"), k(")", "close bracket")] : [k(".", "point"), k("0"), k("-", "minus", "−")];
  const rows = [...digits, last].map((r, i) => [left[i], ...r, op[i]]);
  return { extra: calculus ? [k("sin()", "sine", "sin", 1), k("cos()", "cosine", "cos", 1), k("exp()", "e to the power", <span>e<sup>□</sup></span>, 1), k("ln()", "natural log", "ln", 1)] : [], rows };
}

export function WorkPad({ problem, lines, onChange, disabled }: { problem: string; lines: string[]; onChange: (lines: string[]) => void; disabled?: boolean }) {
  const inputs = React.useRef<(HTMLInputElement | null)[]>([]);
  const [at, setAt] = React.useState(0);
  const [touch, setTouch] = React.useState(false);
  const [native, setNative] = React.useState(false);
  React.useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  const { extra, rows } = React.useMemo(() => layout(problem), [problem]);
  const caret = React.useRef<{ line: number; pos: number } | null>(null);

  // After a key is pressed React rewrites the input; put the cursor back where it belongs.
  React.useLayoutEffect(() => {
    const c = caret.current;
    if (!c) return;
    caret.current = null;
    const el = inputs.current[c.line];
    el?.focus();
    el?.setSelectionRange(c.pos, c.pos);
  }, [lines]);

  const set = (line: number, text: string, pos: number) => {
    caret.current = { line, pos };
    onChange(lines.map((l, i) => (i === line ? text : l)));
  };
  const spot = () => {
    const el = inputs.current[at];
    const text = lines[at] ?? "";
    return { text, a: el?.selectionStart ?? text.length, b: el?.selectionEnd ?? text.length };
  };
  const press = (key: Key) => {
    const { text, a, b } = spot();
    set(at, text.slice(0, a) + key.put + text.slice(b), a + key.put.length - (key.back ?? 0));
  };
  const erase = () => {
    const { text, a, b } = spot();
    if (a !== b) return set(at, text.slice(0, a) + text.slice(b), a);
    if (a > 0) return set(at, text.slice(0, a - 1) + text.slice(a), a - 1);
    if (!text && lines.length > 1) remove(at);
  };
  const move = (d: number) => {
    const { text, a } = spot();
    const pos = Math.max(0, Math.min(text.length, a + d));
    inputs.current[at]?.focus();
    inputs.current[at]?.setSelectionRange(pos, pos);
  };
  const add = () => {
    if (lines.length >= 12) return;
    caret.current = { line: at + 1, pos: 0 };
    setAt(at + 1);
    onChange([...lines.slice(0, at + 1), "", ...lines.slice(at + 1)]);
  };
  const remove = (i: number) => {
    const to = Math.max(0, i - 1);
    caret.current = { line: to, pos: (lines[to === i ? i + 1 : to] ?? "").length };
    setAt(to);
    onChange(lines.filter((_, j) => j !== i));
  };

  const keyCls = "flex h-12 select-none items-center justify-center rounded-lg text-xl font-medium active:bg-brand active:text-[hsl(185_37%_11%)] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  // Keys must not take focus from the line being written.
  const hold = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault();

  return (
    <div>
      <ol className="squared overflow-hidden rounded-xl elev-1">
        {lines.map((l, i) => {
          const r = readLine(l);
          return (
            <li key={i} className={cn("relative border-b border-border py-2 pl-3 pr-2 last:border-b-0", at === i && "bg-brand/25 shadow-[inset_4px_0_0_hsl(var(--foreground))]")}>
              <div className="flex items-center gap-3">
                <span className="figure w-4 text-base font-bold" aria-hidden="true">{i + 1}</span>
                <input
                  ref={(el) => { inputs.current[i] = el; }} value={l} disabled={disabled} maxLength={120} aria-label={"Step " + (i + 1)}
                  onChange={(e) => onChange(lines.map((x, j) => (j === i ? e.target.value : x)))} onFocus={() => setAt(i)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); add(); }
                    if (e.key === "Backspace" && !l && lines.length > 1) { e.preventDefault(); remove(i); }
                  }}
                  inputMode={touch && !native ? "none" : "text"} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false}
                  className="h-10 min-w-0 flex-1 bg-transparent font-mono text-xl outline-none"
                />
                {lines.length > 1 && <button type="button" onClick={() => remove(i)} aria-label={"Remove step " + (i + 1)} className="rounded-md p-2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
              </div>
              {r && (
                <div className="pb-1 pl-7 text-base" aria-live="polite">
                  {"latex" in r ? <span className="block overflow-x-auto text-lg scroll-thin"><Tex>{r.latex}</Tex></span>
                    : "ask" in r ? (
                      <span className="flex flex-wrap items-center gap-2 text-sm">Which did you mean?
                        {r.ask.options.map((o) => (
                          <button key={o.text} type="button" className="rounded-lg border px-3 py-1.5 hover:bg-accent" onClick={() => onChange(lines.map((x, j) => (j === i ? applyClarification({ problem: "", attempt: x }, o).attempt : x)))}><Tex>{o.label}</Tex></button>
                        ))}
                      </span>
                    ) : <span className="text-sm text-warning">Slate can&apos;t read this line yet.</span>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={add} disabled={disabled || lines.length >= 12} className="mt-2 flex h-10 items-center gap-1.5 rounded-full px-3 text-[15px] font-semibold hover:bg-accent"><Plus className="h-4 w-4" /> Add a step</button>

      <div className="mt-3 space-y-2 -mx-1 rounded-2xl bg-secondary p-2" role="group" aria-label="Maths keypad">
        {extra.length > 0 && <div className="grid grid-cols-4 gap-2">{extra.map((x) => <button key={x.put} type="button" onPointerDown={hold} onMouseDown={hold} onClick={() => press(x)} aria-label={x.say} className={cn(keyCls, "bg-foreground/[0.09]")}>{x.show}</button>)}</div>}
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-5 gap-2">
            {r.map((x) => <button key={x.put + x.say} type="button" onPointerDown={hold} onMouseDown={hold} onClick={() => press(x)} aria-label={x.say} disabled={disabled} className={cn(keyCls, /^\d$/.test(x.put) ? "bg-card" : "bg-foreground/[0.09]")}>{x.show}</button>)}
          </div>
        ))}
        <div className="grid grid-cols-5 gap-2">
          <button type="button" onPointerDown={hold} onMouseDown={hold} onClick={() => move(-1)} aria-label="Move left" className={cn(keyCls, "bg-foreground/[0.09]")}><ChevronLeft className="h-5 w-5" /></button>
          <button type="button" onPointerDown={hold} onMouseDown={hold} onClick={() => move(1)} aria-label="Move right" className={cn(keyCls, "bg-foreground/[0.09]")}><ChevronRight className="h-5 w-5" /></button>
          <button type="button" onPointerDown={hold} onMouseDown={hold} onClick={erase} aria-label="Delete" className={cn(keyCls, "bg-foreground/[0.09]")}><Delete className="h-5 w-5" /></button>
          <button type="button" onPointerDown={hold} onMouseDown={hold} onClick={add} aria-label="Next step" className={cn(keyCls, "bg-foreground/[0.09]", !touch && "col-span-2")}><CornerDownLeft className="h-5 w-5" /></button>
          {touch && <button type="button" aria-pressed={native} aria-label="Use the phone's keyboard" onClick={() => { setNative(!native); inputs.current[at]?.blur(); setTimeout(() => inputs.current[at]?.focus(), 50); }} className={cn(keyCls, native ? "bg-brand text-[hsl(185_37%_11%)]" : "bg-foreground/[0.09]")}><Keyboard className="h-5 w-5" /></button>}
        </div>
      </div>
    </div>
  );
}
