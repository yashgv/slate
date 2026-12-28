import { cn } from "@/lib/utils";

/**
 * The Slate mark: a dot that slipped. Cut a whole dot down the middle, move
 * one half by a step, and it is both a mistake and an S. Point at it and it
 * puts itself right (.mark in globals.css). One colour, always the text's own.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="6.5 2 19 28" className={cn("mark h-8 w-auto", className)} fill="currentColor" aria-hidden="true">
      <path d="M16.2 2.5a9 9 0 0 0 0 18z" />
      <path d="M15.8 11.5a9 9 0 0 1 0 18z" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("font-display text-[23px] font-extrabold leading-none tracking-[-0.035em]", className)}>Slate</span>;
}

/** Mark and wordmark together: the default way the brand appears. */
export function Lockup({ className, size = "md" }: { className?: string; size?: "md" | "lg" }) {
  return (
    <span className={cn("lockup inline-flex items-center text-foreground", size === "lg" ? "gap-3" : "gap-2", className)}>
      <LogoMark className={size === "lg" ? "h-12" : "h-7"} />
      <Wordmark className={size === "lg" ? "text-[42px]" : undefined} />
    </span>
  );
}
