"use client";

import * as React from "react";
import { ChevronDown, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ACTIONS, MOBJECT_TYPES, type Frame, type Scene, type SceneObject } from "@/lib/schema";
import { cn } from "@/lib/utils";

function sceneSeconds(scene: Scene) {
  return scene.frames.reduce((max, f) => Math.max(max, f.t + f.duration), 0);
}

const selectClass =
  "h-7 rounded-md border border-input bg-background/50 px-1.5 text-xs outline-none transition-colors hover:border-foreground/20 focus:border-primary/60 focus:ring-2 focus:ring-primary/20";

export function SceneCard({
  scene,
  index,
  onChange,
  onRemove,
  onMove,
  palette,
  onRegenerate,
  regenerating = false,
}: {
  scene: Scene;
  index: number;
  onChange: (next: Scene) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  palette: string[];
  onRegenerate?: () => void;
  regenerating?: boolean;
}) {
  const [open, setOpen] = React.useState(index === 0);
  const tint = palette[index % palette.length] ?? "#7dd3fc";

  const patch = (p: Partial<Scene>) => onChange({ ...scene, ...p });

  const patchObject = (i: number, p: Partial<SceneObject>) =>
    patch({ objects: scene.objects.map((o, j) => (j === i ? { ...o, ...p } : o)) });

  const patchFrame = (i: number, p: Partial<Frame>) =>
    patch({ frames: scene.frames.map((f, j) => (j === i ? { ...f, ...p } : f)) });

  const addObject = () =>
    patch({
      objects: [
        ...scene.objects,
        { id: "obj" + (scene.objects.length + 1), type: "MathTex", content: "", color: palette[0] },
      ],
    });

  const addFrame = () =>
    patch({
      frames: [
        ...scene.frames,
        {
          t: sceneSeconds(scene),
          action: "Reveal",
          targets: scene.objects.length ? [scene.objects[0].id] : [],
          duration: 1,
          detail: "",
        },
      ],
    });

  return (
    <div
      className="overflow-hidden rounded-xl border bg-background/40 transition-colors hover:border-foreground/15"
      style={{ boxShadow: `inset 3px 0 0 ${tint}` }}
    >
      <div className="flex items-center gap-2 px-3 py-2">
        <span
          className="grid h-6 w-6 shrink-0 place-items-center rounded-md font-mono text-[11px] font-semibold tabular-nums"
          style={{ background: tint + "22", color: tint }}
        >
          {index + 1}
        </span>
        <input
          value={scene.title}
          onChange={(e) => patch({ title: e.target.value })}
          placeholder={"Scene " + scene.id}
          aria-label="Scene title"
          className="min-w-0 flex-1 bg-transparent font-display text-sm font-medium outline-none placeholder:text-muted-foreground"
        />
        {scene.threeD && (
          <span className="rounded border border-violet/40 px-1 font-mono text-[10px] text-violet">3D</span>
        )}
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
          {sceneSeconds(scene).toFixed(1)}s
        </span>
        <div className="flex items-center">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onMove(-1)} aria-label="Move scene up">
            <ChevronDown className="h-4 w-4 rotate-180" />
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onMove(1)} aria-label="Move scene down">
            <ChevronDown className="h-4 w-4" />
          </Button>
          {onRegenerate && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-brand"
              onClick={onRegenerate}
              disabled={regenerating}
              title="Regenerate this scene"
              aria-label="Regenerate this scene"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", regenerating && "animate-spin text-brand")} />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-destructive"
            onClick={onRemove}
            aria-label="Delete scene"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label={open ? "Collapse scene" : "Expand scene"}
          >
            <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
          </Button>
        </div>
      </div>

      <div className="space-y-3 border-t border-border/60 px-3 py-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>Goal</Label>
            <Input
              value={scene.goal}
              onChange={(e) => patch({ goal: e.target.value })}
              placeholder="What should the viewer understand?"
              className="h-8 text-sm"
            />
          </div>
          <div className="space-y-1">
            <Label>Core visual</Label>
            <Input
              value={scene.visual}
              onChange={(e) => patch({ visual: e.target.value })}
              placeholder="The one image that moves"
              className="h-8 text-sm"
            />
          </div>
        </div>

        <div className="space-y-1">
          <Label>Equations</Label>
          <Textarea
            value={scene.equations.join("\n")}
            onChange={(e) => patch({ equations: e.target.value.split("\n") })}
            onBlur={() => patch({ equations: scene.equations.map((s) => s.trim()).filter(Boolean) })}
            placeholder={"LaTeX, one step per line\n\\frac{(1+h)^2-1}{h}\n2+h"}
            spellCheck={false}
            className="min-h-[52px] font-mono text-xs leading-relaxed"
            style={{ minHeight: Math.min(160, 26 + 18 * Math.max(2, scene.equations.length)) }}
          />
        </div>

        {open && (
          <>
            <div className="space-y-1">
              <Label>Caption</Label>
              <Textarea
                value={scene.narration}
                onChange={(e) => patch({ narration: e.target.value })}
                placeholder="One short line shown on screen"
                className="min-h-[44px] text-sm"
              />
            </div>

            <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={scene.threeD}
                onChange={(e) => patch({ threeD: e.target.checked })}
                className="h-3.5 w-3.5 accent-primary"
              />
              3D scene (surfaces, solids, space curves, vectors in R³)
            </label>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Objects</Label>
                <Button variant="ghost" size="sm" className="h-6 px-2" onClick={addObject}>
                  <Plus className="h-3 w-3" /> Add
                </Button>
              </div>

              {scene.objects.map((o, i) => (
                <div
                  key={i}
                  className="grid grid-cols-[minmax(0,5rem)_minmax(0,7rem)_minmax(0,1fr)_auto_auto] items-center gap-1.5"
                >
                  <Input
                    value={o.id}
                    onChange={(e) => patchObject(i, { id: e.target.value })}
                    className="h-7 font-mono text-xs"
                    aria-label="Object id"
                  />
                  <select
                    value={String(o.type)}
                    onChange={(e) => patchObject(i, { type: e.target.value })}
                    className={selectClass}
                    aria-label="Object type"
                  >
                    {!(MOBJECT_TYPES as readonly string[]).includes(String(o.type)) && (
                      <option value={String(o.type)}>{String(o.type)}</option>
                    )}
                    {MOBJECT_TYPES.map((t) => (
                      <option key={t} value={t} className="bg-popover">
                        {t}
                      </option>
                    ))}
                  </select>
                  <Input
                    value={o.content}
                    onChange={(e) => patchObject(i, { content: e.target.value })}
                    placeholder="LaTeX, or f(x) = ... on [a, b]"
                    className="h-7 text-xs"
                    aria-label="Object content"
                  />
                  <input
                    type="color"
                    value={o.color ?? palette[0] ?? "#7dd3fc"}
                    onChange={(e) => patchObject(i, { color: e.target.value })}
                    className="h-7 w-7 cursor-pointer rounded-md border border-input bg-transparent p-0.5"
                    aria-label="Object colour"
                  />
                  <button
                    type="button"
                    onClick={() => patch({ objects: scene.objects.filter((_, j) => j !== i) })}
                    className="text-muted-foreground hover:text-destructive"
                    aria-label="Remove object"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Beats</Label>
                <Button variant="ghost" size="sm" className="h-6 px-2" onClick={addFrame}>
                  <Plus className="h-3 w-3" /> Add
                </Button>
              </div>

              {scene.frames.map((f, i) => (
                <div key={i} className="space-y-1 rounded-lg border border-border/60 bg-background/30 p-1.5">
                  <div className="grid grid-cols-[3.2rem_minmax(0,8rem)_minmax(0,1fr)_3.6rem_auto] items-center gap-1.5">
                    <Input
                      type="number"
                      step={0.1}
                      value={f.t}
                      onChange={(e) => patchFrame(i, { t: Number(e.target.value) })}
                      className="h-7 font-mono text-xs tabular-nums"
                      aria-label="Start time (s)"
                      title="Start (s)"
                    />
                    <select
                      value={String(f.action)}
                      onChange={(e) => patchFrame(i, { action: e.target.value })}
                      className={selectClass}
                      aria-label="Action"
                    >
                      {!(ACTIONS as readonly string[]).includes(String(f.action)) && (
                        <option value={String(f.action)}>{String(f.action)}</option>
                      )}
                      {ACTIONS.map((a) => (
                        <option key={a} value={a} className="bg-popover">
                          {a}
                        </option>
                      ))}
                    </select>
                    <Input
                      value={f.targets.join(", ")}
                      onChange={(e) =>
                        patchFrame(i, {
                          targets: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="target ids"
                      className="h-7 font-mono text-xs"
                      aria-label="Targets"
                    />
                    <Input
                      type="number"
                      step={0.1}
                      value={f.duration}
                      onChange={(e) => patchFrame(i, { duration: Number(e.target.value) })}
                      className="h-7 font-mono text-xs tabular-nums"
                      aria-label="Duration (s)"
                      title="Duration (s)"
                    />
                    <button
                      type="button"
                      onClick={() => patch({ frames: scene.frames.filter((_, j) => j !== i) })}
                      className="text-muted-foreground hover:text-destructive"
                      aria-label="Remove beat"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <Input
                    value={f.detail ?? ""}
                    onChange={(e) => patchFrame(i, { detail: e.target.value })}
                    placeholder="What moves, where to, and why it matters"
                    className="h-7 border-transparent bg-transparent text-xs text-muted-foreground focus-visible:text-foreground"
                    aria-label="Beat detail"
                  />
                </div>
              ))}
            </div>

            <div className="space-y-1">
              <Label>Emphasis</Label>
              <Input
                value={scene.look.emphasis}
                onChange={(e) => patch({ look: { ...scene.look, emphasis: e.target.value } })}
                placeholder="Which object carries the point?"
                className="h-7 text-xs"
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
