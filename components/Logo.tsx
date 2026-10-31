import { cn } from "@/lib/utils";

/**
 * The Slate mark: two frames, violet and cyan, converging. Where they overlap
 * is a solid square: two views of an idea meeting in one insight. It reads at
 * 16px (two outlines and a block) and needs no gradient to survive mono.
 *
 * `uid` keeps the gradient id unique when the mark appears more than once on
 * a page (nav and footer).
 */
export function LogoMark({ className, uid = "m", mono = false }: { className?: string; uid?: string; mono?: boolean }) {
  const meet = "slate-meet-" + uid;
  const a = mono ? "currentColor" : "hsl(var(--brand))";
  const b = mono ? "currentColor" : "hsl(var(--cyan-fill))";
  return (
    <svg viewBox="0 0 32 32" className={cn("h-8 w-8", className)} aria-hidden="true">
      <defs>
        <linearGradient id={meet} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      </defs>
      {/* Frame one, upper left. */}
      <rect x="3" y="3" width="17.5" height="17.5" rx="4.5" fill="none" stroke={a} strokeWidth="2.4" />
      {/* Frame two, lower right. */}
      <rect x="11.5" y="11.5" width="17.5" height="17.5" rx="4.5" fill="none" stroke={b} strokeWidth="2.4" />
      {/* Where they meet. */}
      <path d="M11.5 16 a4.5 4.5 0 0 1 4.5 -4.5 h4.5 v4.5 a4.5 4.5 0 0 1 -4.5 4.5 h-4.5 z" fill={`url(#${meet})`} />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("text-[18px] font-semibold tracking-[-0.03em] text-foreground", className)}>Slate</span>;
}

/** Mark and wordmark together: the default way the brand appears. */
export function Lockup({ className, uid, size = "md" }: { className?: string; uid?: string; size?: "md" | "lg" }) {
  return (
    <span className={cn("inline-flex items-center", size === "lg" ? "gap-3" : "gap-2", className)}>
      <LogoMark uid={uid} className={size === "lg" ? "h-10 w-10" : "h-6 w-6"} />
      <Wordmark className={size === "lg" ? "text-[30px]" : undefined} />
    </span>
  );
}
