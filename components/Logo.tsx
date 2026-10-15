import { cn } from "@/lib/utils";

/** Kinema mark: a frame with a traced curve and the dot riding its tip. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("h-8 w-8", className)} aria-hidden="true">
      <defs>
        <linearGradient id="kinema-g" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="hsl(var(--primary))" />
          <stop offset="0.55" stopColor="hsl(var(--rose))" />
          <stop offset="1" stopColor="hsl(var(--violet))" />
        </linearGradient>
        <radialGradient id="kinema-dot">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.35" stopColor="hsl(var(--violet))" />
          <stop offset="1" stopColor="hsl(var(--violet))" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="1.5" y="1.5" width="29" height="29" rx="8" fill="hsl(var(--card))" stroke="url(#kinema-g)" strokeWidth="1.5" />
      <path d="M7 24 C 12 24, 14 10, 24 9" fill="none" stroke="url(#kinema-g)" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="24" cy="9" r="5" fill="url(#kinema-dot)" />
      <circle cx="24" cy="9" r="1.6" fill="#fff" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-display text-[17px] font-semibold tracking-tight", className)}>
      Kinema
    </span>
  );
}
