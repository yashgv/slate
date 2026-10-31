import Link from "next/link";
import { LogoMark, Wordmark } from "@/components/Logo";
import { cn } from "@/lib/utils";

/** The studio's top bar: the mark (back to the dashboard), then whatever the page puts in it. */
export function AppHeader({ children, className }: { children?: React.ReactNode; className?: string }) {
  return (
    <header className={cn("flex h-14 shrink-0 items-center gap-3 border-b border-border/60 bg-background/70 px-4 backdrop-blur sm:px-5", className)}>
      <Link
        href="/app"
        className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Back to your lessons"
      >
        <LogoMark className="h-7 w-7" />
        <Wordmark className="hidden sm:inline" />
      </Link>
      {children}
    </header>
  );
}
