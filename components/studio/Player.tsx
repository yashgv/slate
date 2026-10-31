"use client";

import * as React from "react";
import { Download, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { formatTime } from "@/lib/client";
import type { Segment } from "@/lib/lesson";
import { cn } from "@/lib/utils";

export type PlayerHandle = {
  seek: (t: number) => void;
  play: () => void;
  pause: () => void;
  time: () => number;
  playing: () => boolean;
};

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

/**
 * The lesson video with a transport built from the real scene segments the
 * renderer measured: each scene is a block on the timeline, and the titles,
 * colours and positions all come from the lesson. Keyboard: Space/K play,
 * ←/→ 5 s, Shift+←/→ previous/next scene, </> speed.
 */
export const Player = React.forwardRef<
  PlayerHandle,
  {
    src: string;
    poster?: string;
    downloadHref: string;
    segments: Segment[];
    titles: Record<string, string>;
    colors: string[];
    background: string;
    aspect: string;
    onTime: (t: number) => void;
  }
>(function Player({ src, poster, downloadHref, segments, titles, colors, background, aspect, onTime }, ref) {
  const video = React.useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = React.useState(false);
  const [time, setTime] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  const [speed, setSpeed] = React.useState(1);
  const [ready, setReady] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  React.useImperativeHandle(ref, () => ({
    seek: (t) => {
      if (video.current) video.current.currentTime = Math.max(0, t);
    },
    play: () => void video.current?.play().catch(() => undefined),
    pause: () => video.current?.pause(),
    time: () => video.current?.currentTime ?? 0,
    playing: () => Boolean(video.current && !video.current.paused),
  }));

  const total = duration || (segments.length ? segments[segments.length - 1].start + segments[segments.length - 1].duration : 0);
  // Scene under the playhead; the last scene also owns the very end of the video.
  const current = segments.findIndex((s, i) => time >= s.start && (i === segments.length - 1 || time < segments[i + 1].start));

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
  };
  const seekBy = (d: number) => {
    if (video.current) video.current.currentTime = Math.min(total, Math.max(0, video.current.currentTime + d));
  };
  const jumpScene = (dir: 1 | -1) => {
    if (!segments.length || !video.current) return;
    const i = current === -1 ? 0 : current;
    // "Previous" from inside a scene first returns to that scene's start.
    const target = dir === -1 && time - segments[i].start > 1.5 ? i : Math.min(segments.length - 1, Math.max(0, i + dir));
    video.current.currentTime = segments[target].start + 0.01;
  };
  const setRate = (r: number) => {
    setSpeed(r);
    if (video.current) video.current.playbackRate = r;
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLButtonElement && (e.key === " " || e.key === "Enter")) return;
    if (e.key === " " || e.key.toLowerCase() === "k") {
      e.preventDefault();
      toggle();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      if (e.shiftKey) jumpScene(1);
      else seekBy(5);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (e.shiftKey) jumpScene(-1);
      else seekBy(-5);
    } else if (e.key === ">" || e.key === "<") {
      const i = SPEEDS.indexOf(speed);
      setRate(SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, i + (e.key === ">" ? 1 : -1)))]);
    }
  };

  const ratio = aspect === "9:16" ? "9 / 16" : aspect === "1:1" ? "1 / 1" : "16 / 9";

  return (
    <div className="space-y-2" onKeyDown={onKey}>
      <div
        className={cn("relative mx-auto overflow-hidden rounded-xl border shadow-[0_30px_80px_-40px_rgba(0,0,0,0.9)]", aspect === "9:16" ? "max-w-[22rem]" : aspect === "1:1" ? "max-w-[34rem]" : "")}
        style={{ background, aspectRatio: ratio }}
      >
        {/* eslint-disable-next-line jsx-a11y/media-has-caption -- the video has no narration track yet; captions are burned in */}
        <video
          ref={video}
          src={src}
          poster={poster}
          playsInline
          preload="metadata"
          className="h-full w-full cursor-pointer"
          onClick={toggle}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            setTime(t);
            onTime(t);
          }}
          onLoadedMetadata={(e) => {
            setDuration(e.currentTarget.duration);
            setReady(true);
          }}
          onError={() => setFailed(true)}
          aria-label="Lesson video"
        />
        {!playing && ready && (
          <button
            type="button"
            onClick={toggle}
            aria-label="Play"
            className="absolute inset-0 grid place-items-center bg-black/10 transition-colors hover:bg-black/20 focus-visible:outline-none"
          >
            <span className="grid h-14 w-14 place-items-center rounded-full bg-background/80 shadow-lg ring-1 ring-foreground/10 backdrop-blur">
              <Play className="ml-0.5 h-6 w-6 fill-current" />
            </span>
          </button>
        )}
        {failed && (
          <div className="absolute inset-0 grid place-items-center bg-background/90 p-6 text-center text-sm text-muted-foreground">
            The video file could not be loaded. It may have been removed to free space; render the lesson again.
          </div>
        )}
      </div>

      {/* Timeline: one block per scene, sized by its real length. */}
      <div className="px-0.5">
        <div
          className="relative flex h-7 cursor-pointer items-center gap-[3px]"
          role="slider"
          tabIndex={0}
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={Math.round(total)}
          aria-valuenow={Math.round(time)}
          aria-valuetext={formatTime(time) + " of " + formatTime(total) + (current >= 0 ? ", " + (titles[segments[current].scene] ?? segments[current].scene) : "")}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const t = ((e.clientX - r.left) / r.width) * total;
            if (video.current) video.current.currentTime = t;
          }}
        >
          {(segments.length ? segments : [{ scene: "", start: 0, duration: total || 1 }]).map((s, i) => {
            const fill = Math.min(1, Math.max(0, (time - s.start) / (s.duration || 1)));
            const color = colors[i % colors.length];
            return (
              <div
                key={s.scene + i}
                className="group relative h-1.5 overflow-hidden rounded-full transition-[height] hover:h-2.5"
                style={{ flexGrow: Math.max(s.duration, 0.1), flexBasis: 0, background: color + "33" }}
                title={(titles[s.scene] ?? s.scene) + " · " + formatTime(s.start)}
              >
                <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: fill * 100 + "%", background: color }} />
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-1 text-xs">
          <button type="button" onClick={() => jumpScene(-1)} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Previous scene">
            <SkipBack className="h-4 w-4" />
          </button>
          <button type="button" onClick={toggle} className="rounded-md p-1.5 hover:bg-secondary" aria-label={playing ? "Pause" : "Play"}>
            {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
          </button>
          <button type="button" onClick={() => jumpScene(1)} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Next scene">
            <SkipForward className="h-4 w-4" />
          </button>
          <span className="figure ml-1 text-muted-foreground">
            {formatTime(time)} / {formatTime(total)}
          </span>
          {current >= 0 && (
            <span className="ml-2 hidden truncate text-muted-foreground sm:inline">
              Scene {current + 1} · <span className="text-foreground/90">{titles[segments[current].scene] ?? ""}</span>
            </span>
          )}
          <div className="ml-auto flex items-center gap-1">
            <label className="sr-only" htmlFor="speed">
              Playback speed
            </label>
            <select
              id="speed"
              value={speed}
              onChange={(e) => setRate(Number(e.target.value))}
              className="figure h-7 rounded-md border border-input bg-background/60 px-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s}×
                </option>
              ))}
            </select>
            <a href={downloadHref} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Download MP4" title="Download MP4">
              <Download className="h-4 w-4" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
});
