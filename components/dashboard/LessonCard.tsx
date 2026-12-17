import Link from "next/link";
import { Check, Clock, Film, Link2, TriangleAlert } from "lucide-react";
import { StatusPill } from "@/components/StatusPill";
import { formatTime, lessonFileUrl, relativeTime } from "@/lib/client";
import type { LessonSummary } from "@/lib/lesson";

/** One lesson in a grid: its key frame, title and the facts that matter (all from the server). */
export function LessonCard({ lesson: l }: { lesson: LessonSummary }) {
  return (
    <Link
      href={"/lesson/" + l.id}
      className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card/60 transition-all hover:-translate-y-0.5 hover:border-border hover:bg-card hover:shadow-[0_20px_50px_-24px_rgba(0,0,0,0.9)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="relative aspect-video overflow-hidden bg-[#0f141a]">
        {l.thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={lessonFileUrl(l.id, l.thumb)} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
        ) : (
          <Placeholder seed={l.id} />
        )}
        <div className="absolute left-2.5 top-2.5">
          <StatusPill status={l.status} className="bg-background/80 backdrop-blur" />
        </div>
        {l.duration != null && (
          <span className="figure absolute bottom-2.5 right-2.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] text-white">{formatTime(l.duration)}</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="line-clamp-2 font-medium leading-snug">{l.title}</p>
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-[11px] text-muted-foreground">
          {l.scenes > 0 && (
            <span className="flex items-center gap-1"><Film className="h-3 w-3" /> {l.scenes} scenes</span>
          )}
          {l.checks.passed + l.checks.failed > 0 && (
            l.checks.failed ? (
              <span className="flex items-center gap-1 text-warning"><TriangleAlert className="h-3 w-3" /> {l.checks.failed} check{l.checks.failed === 1 ? "" : "s"} failed</span>
            ) : (
              <span className="flex items-center gap-1 text-success"><Check className="h-3 w-3" /> {l.checks.passed} checks</span>
            )
          )}
          {l.shared && <span className="flex items-center gap-1"><Link2 className="h-3 w-3" /> shared</span>}
          <span className="ml-auto flex items-center gap-1"><Clock className="h-3 w-3" /> {relativeTime(l.updatedAt)}</span>
        </div>
      </div>
    </Link>
  );
}

/** Curves for lessons with no key frame yet, on [0, 1] -> [0, 1]. */
const SHAPES: ((x: number) => number)[] = [
  (x) => x * x,
  (x) => 0.5 + 0.38 * Math.sin(x * 2 * Math.PI),
  (x) => (Math.exp(3 * x) - 1) / (Math.exp(3) - 1),
  (x) => 0.5 + 0.4 * Math.cos(x * 3 * Math.PI) * (1 - x),
  (x) => 1 - Math.pow(2 * x - 1, 2),
  (x) => 0.5 + 0.45 * Math.tanh(8 * (x - 0.5)),
];

/** A lesson with no key frame yet: a quiet curve in the brand colours, a different one per lesson. */
export function Placeholder({ seed }: { seed: string }) {
  const n = [...seed].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) >>> 0;
  const shape = SHAPES[n % SHAPES.length];
  const d = Array.from({ length: 61 }, (_, i) => {
    const x = i / 60;
    return (i ? "L" : "M") + (14 + x * 132).toFixed(1) + " " + (78 - shape(x) * 62).toFixed(1);
  }).join(" ");
  return (
    <svg viewBox="0 0 160 90" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id={"ph-" + seed} x1="0" x2="1">
          <stop offset="0" stopColor="#7dd3fc" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
      </defs>
      <path d="M10 80 H150 M14 84 V8" stroke="#e6ecf2" strokeOpacity="0.12" strokeWidth="0.8" />
      <path d={d} fill="none" stroke={`url(#ph-${seed})`} strokeWidth="2" strokeLinecap="round" strokeOpacity="0.7" />
    </svg>
  );
}
