"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clapperboard, Compass, FlaskConical, FolderHeart, Inbox, LayoutGrid, LineChart, Lock, Menu, PenLine, ScanSearch, Settings, ShieldCheck, Target, Users, UserRound, X } from "lucide-react";
import { Lockup } from "@/components/Logo";
import { useSession } from "@/lib/client";
import { cn } from "@/lib/utils";

/** The classroom, the experiences, then the learner's own material. Every item is a working page. */
const NAV = [
  { href: "/app/teach", label: "Classroom", icon: Users },
  { href: "/app", label: "Explore", icon: Compass },
  { href: "/app/trace", label: "Trace", icon: ScanSearch },
  { href: "/app/lab", label: "Lab", icon: FlaskConical },
  { href: "/app/studio", label: "Motion Studio", icon: Clapperboard },
  { href: "/gallery", label: "Gallery", icon: LayoutGrid },
  { href: "/app/practice", label: "Practice", icon: Target },
  { href: "/app/progress", label: "My Learning", icon: LineChart },
];

const MORE = [
  { href: "/app/collections", label: "Collections", icon: FolderHeart },
  { href: "/app/shared", label: "Shared with me", icon: Inbox },
  { href: "/app/settings", label: "Settings", icon: Settings },
  { href: "/privacy", label: "Privacy", icon: ShieldCheck },
];

/** The dashboard frame: a sidebar on desktop, a drawer on phones. */
export function Shell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const path = usePathname();
  const session = useSession();
  React.useEffect(() => setOpen(false), [path]);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      {/* Phone bar */}
      <div className="field sticky top-0 z-30 flex h-14 items-center gap-3 px-4 lg:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="-ml-1 rounded-md p-1.5 hover:bg-foreground/10"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>
        <Link href="/app" aria-label="Slate home">
          <Lockup />
        </Link>
      </div>

      {open && <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setOpen(false)} aria-hidden="true" />}

      <aside
        className={cn(
          "dark fixed inset-y-0 left-0 z-50 flex w-[15.5rem] flex-col bg-sidebar text-foreground transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
        aria-label="Sidebar"
      >
        <div className="flex h-16 items-center justify-between px-5">
          <Link href="/app" aria-label="Slate dashboard" className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Lockup />
          </Link>
          <button type="button" onClick={() => setOpen(false)} className="rounded-md p-1 text-muted-foreground hover:text-foreground lg:hidden" aria-label="Close navigation">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-3">
          <Link
            href="/app#new"
            className="flex h-10 items-center justify-center gap-2 rounded-full border-[1.5px] border-input text-sm font-semibold transition-colors hover:border-foreground"
          >
            <PenLine className="h-4 w-4" /> Ask about anything
          </Link>
        </div>

        <nav className="mt-6 flex-1 space-y-6 overflow-y-auto px-3 scroll-thin" aria-label="Dashboard">
          <ul className="space-y-0.5">
            {NAV.map((n) => {
              const active = n.href === "/app" ? path === "/app" : path.startsWith(n.href);
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-full px-3 py-2 text-[15px] transition-colors",
                      active ? "bg-primary font-bold text-primary-foreground" : "text-foreground/80 hover:bg-foreground/[0.07] hover:text-foreground",
                    )}
                  >
                    <n.icon className="h-4 w-4" /> {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
          <div>
            <p className="t-meta px-3">Your things</p>
            <ul className="mt-2 space-y-0.5">
              {MORE.map((n) => {
                const active = path.startsWith(n.href);
                return (
                  <li key={n.href}>
                    <Link
                      href={n.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-full px-3 py-2 text-[15px] transition-colors",
                        active ? "bg-primary font-bold text-primary-foreground" : "text-foreground/80 hover:bg-foreground/[0.07] hover:text-foreground",
                      )}
                    >
                      <n.icon className="h-4 w-4" /> {n.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>

        <div className="m-3 border-t border-border px-2 pb-1 pt-4">
          {session.user ? (
            <>
              <p className="flex items-center gap-2 truncate text-sm font-medium"><UserRound className="h-3.5 w-3.5 text-primary" /> {session.user.name || session.user.email}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">Private by default, on every device you sign in to. <Link href="/app/settings" className="underline underline-offset-2">Account</Link></p>
            </>
          ) : (
            <>
              <p className="flex items-center gap-2 text-sm font-medium"><Lock className="h-3.5 w-3.5 text-success" /> Private to this browser</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">No account needed. <Link href="/app/settings#account" className="underline underline-offset-2">Sign in</Link> to keep your work on every device.</p>
            </>
          )}
        </div>
      </aside>

      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** The heading row at the top of a dashboard page. */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="t-h1">{title}</h1>
        {description && <p className="mt-2 text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
