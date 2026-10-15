"use client";

import * as React from "react";
import { Clapperboard, Loader2, Play, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PanelHeader } from "@/components/PanelHeader";
import { SceneCard, sceneSeconds } from "@/components/SceneCard";
import type { Plan, Scene } from "@/lib/schema";

function EmptyState({ planning }: { planning: boolean }) {
  if (planning) {
    return (
      <div className="space-y-3 px-4 pb-4" aria-busy="true" aria-label="Writing the storyboard">
        {[0.9, 0.6, 1, 0.75].map((w, i) => (
          <div key={i} className="shimmer rounded-xl border bg-secondary/30 p-4">
            <div className="h-3 rounded bg-secondary" style={{ width: w * 60 + "%" }} />
            <div className="mt-3 h-2 rounded bg-secondary/70" style={{ width: w * 90 + "%" }} />
            <div className="mt-2 h-2 rounded bg-secondary/70" style={{ width: w * 40 + "%" }} />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-1 items-center justify-center px-6 pb-10">
      <div className="max-w-xs text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border bg-secondary/40">
          <Clapperboard className="h-5 w-5 text-muted-foreground" />
        </div>
        <p className="mt-4 font-display text-sm font-medium">No storyboard yet</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Describe an idea and the director drafts it here as scene cards. Tweak any beat before
          a single frame renders.
        </p>
      </div>
    </div>
  );
}

export function PlanEditor({
  plan,
  setPlan,
  onRender,
  busy,
  planning,
  stage,
  planModel,
}: {
  plan: Plan | null;
  setPlan: (p: Plan) => void;
  onRender: () => void;
  busy: boolean;
  planning: boolean;
  stage: string;
  planModel?: string | null;
}) {
  if (!plan || planning) {
    return (
      <Card className="flex min-h-[420px] flex-col overflow-hidden lg:h-full lg:min-h-0">
        <PanelHeader step={2} title="Storyboard" subtitle="Scenes, beats and motion — all editable" />
        <EmptyState planning={planning} />
      </Card>
    );
  }

  const durations = plan.scenes.map(sceneSeconds);
  const total = durations.reduce((a, b) => a + b, 0);

  const setScene = (i: number, next: Scene) =>
    setPlan({ ...plan, scenes: plan.scenes.map((s, j) => (j === i ? next : s)) });

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= plan.scenes.length) return;
    const scenes = [...plan.scenes];
    [scenes[i], scenes[j]] = [scenes[j], scenes[i]];
    setPlan({ ...plan, scenes: scenes.map((s, k) => ({ ...s, id: k + 1 })) });
  };

  const remove = (i: number) =>
    setPlan({
      ...plan,
      scenes: plan.scenes.filter((_, j) => j !== i).map((s, k) => ({ ...s, id: k + 1 })),
    });

  const addScene = () =>
    setPlan({
      ...plan,
      scenes: [
        ...plan.scenes,
        {
          id: plan.scenes.length + 1,
          title: "New scene",
          goal: "",
          visual: "",
          narration: "",
          threeD: false,
          objects: [],
          frames: [],
          look: { glow: false, emphasis: "" },
        },
      ],
    });

  const palette = plan.style.palette;

  return (
    <Card className="flex min-h-[560px] flex-col overflow-hidden lg:h-full lg:min-h-0">
      <PanelHeader
        step={2}
        title="Storyboard"
        subtitle={planModel ? <span className="font-mono">directed by {planModel}</span> : undefined}
      >
        <span className="rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
          {plan.scenes.length} scenes · {total.toFixed(0)}s
        </span>
      </PanelHeader>

      {/* Scene lengths at a glance, tinted like each scene card. */}
      <div className="flex gap-0.5 px-4 pb-3" aria-hidden="true">
        {durations.map((d, i) => (
          <div
            key={i}
            className="h-1.5 rounded-full"
            style={{ flexGrow: Math.max(d, 0.5), background: palette[i % palette.length], opacity: 0.85 }}
            title={"Scene " + (i + 1) + " · " + d.toFixed(1) + "s"}
          />
        ))}
      </div>

      <CardContent className="scroll-thin flex-1 space-y-4 overflow-y-auto">
        <div className="space-y-1.5">
          <Label htmlFor="plan-title">Title</Label>
          <Input
            id="plan-title"
            value={plan.title}
            onChange={(e) => setPlan({ ...plan, title: e.target.value })}
            className="h-9 font-display text-[15px] font-medium"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="plan-story">Story arc</Label>
          <Textarea
            id="plan-story"
            value={plan.story}
            onChange={(e) => setPlan({ ...plan, story: e.target.value })}
            className="min-h-[64px] text-sm leading-relaxed"
          />
        </div>

        <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-background/40 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <Label className="normal-case tracking-normal">Background</Label>
            <input
              type="color"
              value={plan.style.background}
              onChange={(e) => setPlan({ ...plan, style: { ...plan.style, background: e.target.value } })}
              className="h-6 w-6 cursor-pointer rounded-md border border-input bg-transparent p-0.5"
              aria-label="Background colour"
            />
          </div>
          <div className="flex items-center gap-2">
            <Label className="normal-case tracking-normal">Palette</Label>
            {palette.map((c, i) => (
              <input
                key={i}
                type="color"
                value={c}
                onChange={(e) =>
                  setPlan({
                    ...plan,
                    style: { ...plan.style, palette: palette.map((p, j) => (j === i ? e.target.value : p)) },
                  })
                }
                className="h-6 w-6 cursor-pointer rounded-md border border-input bg-transparent p-0.5"
                aria-label={"Palette colour " + (i + 1)}
              />
            ))}
          </div>
        </div>

        {plan.scenes.map((scene, i) => (
          <SceneCard
            key={i}
            scene={scene}
            index={i}
            palette={palette}
            onChange={(next) => setScene(i, next)}
            onRemove={() => remove(i)}
            onMove={(dir) => move(i, dir)}
          />
        ))}

        <Button variant="outline" className="w-full border-dashed" onClick={addScene}>
          <Plus className="h-4 w-4" /> Add scene
        </Button>
      </CardContent>

      <div className="border-t border-border/60 p-4">
        <Button variant="brand" size="lg" className="w-full" onClick={onRender} disabled={busy}>
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> {stage}
            </>
          ) : (
            <>
              <Play className="h-4 w-4 fill-current" /> Approve &amp; render
            </>
          )}
        </Button>
      </div>
    </Card>
  );
}
