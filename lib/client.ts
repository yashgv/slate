"use client";

import * as React from "react";
import { BUSY, type LessonSummary, type LessonView } from "./lesson";

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/**
 * A share link's token, when this page is a lesson opened through one
 * (/l/<token>). Sent with lesson requests so the server can authorise the
 * read; one lesson per page, so a module value is enough.
 */
let shareToken: string | null = null;
export function setShareToken(token: string | null) {
  shareToken = token;
}

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const headers: Record<string, string> = { ...((init?.headers as Record<string, string>) ?? {}) };
  if (init?.json !== undefined) headers["Content-Type"] = "application/json";
  if (shareToken && url.startsWith("/api/lessons/")) headers["x-slate-share"] = shareToken;
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    headers,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((json as { error?: string }).error || "Request failed (" + res.status + ")", res.status);
  return json as T;
}

export function lessonFileUrl(id: string, file: string, download = false) {
  const q = new URLSearchParams();
  if (download) q.set("download", "1");
  if (shareToken) q.set("share", shareToken);
  const qs = q.toString();
  return "/api/lessons/" + id + "/files/" + encodeURIComponent(file) + (qs ? "?" + qs : "");
}

/** Is the server working on this lesson (so the page should keep polling)? */
export function isWorking(l: LessonView | null) {
  if (!l) return false;
  return l.active || BUSY.includes(l.status) || l.branches.some((b) => b.clip?.status === "queued" || b.clip?.status === "rendering");
}

/**
 * The lesson, kept fresh: polled every 2 s while the server works on it, not
 * at all while it is idle. Returns a setter for optimistic updates and a
 * reload for after an action.
 */
export function useLesson(id: string) {
  const [lesson, setLesson] = React.useState<LessonView | null>(null);
  const [error, setError] = React.useState<{ message: string; status: number } | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const first = React.useRef(true);

  const reload = React.useCallback(async () => {
    try {
      // The first request of a page load records the view; polls do not.
      const next = await api<LessonView>("/api/lessons/" + id + (first.current ? "?first=1" : ""));
      first.current = false;
      setLesson(next);
      setError(null);
      return next;
    } catch (e: any) {
      setError({ message: e.message, status: e.status ?? 0 });
      return null;
    }
  }, [id]);

  React.useEffect(() => {
    let alive = true;
    const tick = async () => {
      const next = await reload();
      if (!alive) return;
      // Keep polling while busy; also retry a transient failure, more slowly.
      if (isWorking(next)) timer.current = setTimeout(tick, 2000);
      else if (!next) timer.current = setTimeout(tick, 8000);
    };
    void tick();
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
    // Re-arm polling whenever the lesson starts working again.
  }, [reload, lesson ? isWorking(lesson) : false]); // eslint-disable-line react-hooks/exhaustive-deps

  return { lesson, setLesson, error, reload };
}

/**
 * The learner's lessons for the dashboard and library. Refreshed every 4 s
 * while any lesson is still being planned or rendered, so cards update live.
 */
export function useLessons(limit = 200) {
  const [lessons, setLessons] = React.useState<LessonSummary[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const load = async () => {
      try {
        const r = await api<{ lessons: LessonSummary[] }>("/api/lessons?limit=" + limit);
        if (!alive) return;
        setLessons(r.lessons);
        setError(null);
        if (r.lessons.some((l) => BUSY.includes(l.status) || l.status === "draft")) timer = setTimeout(load, 4000);
      } catch (e: any) {
        if (alive) setError(e.message);
      }
    };
    void load();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [limit]);
  return { lessons, error };
}

/** A product event (lib/analytics.ts allowlists names and properties). Never blocks, never throws. */
export function trackEvent(event: string, props: Record<string, string | number | boolean | undefined> = {}) {
  try {
    void fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event, props }), keepalive: true }).catch(() => undefined);
  } catch {
    /* ignore */
  }
}

export function formatTime(s: number) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  return Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
}

export function relativeTime(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86400) return Math.floor(s / 3600) + " h ago";
  if (s < 86400 * 7) return Math.floor(s / 86400) + " d ago";
  return new Date(iso).toLocaleDateString();
}

export type SessionUser = { id: string; email: string; name: string; createdAt: string };

/** Who is signed in here (null while loading or when nobody is). Refreshed on "slate-session" events. */
export function useSession() {
  const [state, setState] = React.useState<{ user: SessionUser | null; loaded: boolean }>({ user: null, loaded: false });
  React.useEffect(() => {
    let alive = true;
    const load = () =>
      api<{ user: SessionUser | null }>("/api/auth/session")
        .then((r) => alive && setState({ user: r.user, loaded: true }))
        .catch(() => alive && setState({ user: null, loaded: true }));
    void load();
    window.addEventListener("slate-session", load);
    return () => {
      alive = false;
      window.removeEventListener("slate-session", load);
    };
  }, []);
  return state;
}
