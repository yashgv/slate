"use client";

import * as React from "react";
import { Loader2, Plus, RefreshCw, Save, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SceneCard } from "@/components/SceneCard";
import type { Notation, Plan, Scene } from "@/lib/schema";

/** Symbols and their colours: the colour key the whole video follows. */
function NotationKey({ notation, palette, onChange }: { notation: Notation[]; palette: string[]; onChange: (next: Notation[]) => void }) {
  const patch = (i: number, p: Partial<Notation>) => onChange(notation.map((n, j) => (j === i ? { ...n, ...p } : n)));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label>Notation</Label>
        <Button variant="ghost" size="sm" className="h-6 px-2" onClick={() => onChange([...notation, { symbol: "", meaning: "", color: palette[notation.length % palette.length] }])}>
          <Plus className="h-3 w-3" /> Symbol
        </Button>
      </div>
      {notation.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">No symbols yet. Each one you add keeps a single colour in every scene and equation.</p>
      ) : (
        <div className="grid gap-1.5">
          {notation.map((n, i) => (
            <div key={i} className="flex items-center gap-1.5 rounded-lg border bg-background/40 px-1.5 py-1">
              <input
                type="color"
                value={n.color}
                onChange={(e) => patch(i, { color: e.target.value })}
                className="h-6 w-6 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-0.5"
                aria-label={"Colour of " + (n.symbol || "symbol")}
              />
              <input
                value={n.symbol}
                onChange={(e) => patch(i, { symbol: e.target.value })}
                placeholder="h"
                className="w-14 shrink-0 bg-transparent font-mono text-xs outline-none"
                style={{ color: n.color }}
                aria-label="Symbol (LaTeX)"
              />
              <input
                value={n.meaning}
                onChange={(e) => patch(i, { meaning: e.target.value })}
                placeholder="meaning"
                className="min-w-0 flex-1 bg-transparent text-xs text-muted-foreground outline-none focus:text-foreground"
                aria-label="Meaning"
              />
              <button type="button" onClick={() => onChange(notation.filter((_, j) => j !== i))} className="shrink-0 text-muted-foreground hover:text-destructive" aria-label={"Remove " + (n.symbol || "symbol")}>
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const squash = (s: string) => s.replace(/\s+/g, "");

/**
 * A derivation step whose formula was edited or removed from `equations` no
 * longer describes what the video will show: drop it rather than let the
 * server put the old formula back.
 */
function prune(plan: Plan): Plan {
  return {
    ...plan,
    scenes: plan.scenes.map((s) => {
      const shown = new Set(s.equations.map(squash));
      return { ...s, derivation: s.derivation.filter((d) => shown.has(squash(d.latex))) };
    }),
  };
}

export function StoryboardEditor({
  plan,
  canEdit,
  locked,
  onSave,
  onRedraftScene,
  onRedraftAll,
}: {
  plan: Plan;
  canEdit: boolean;
  /** The lesson is generating: edits would be overwritten. */
  locked: boolean;
  onSave: (plan: Plan) => Promise<void>;
  onRedraftScene: (index: number, note: string) => Promise<void>;
  onRedraftAll: () => Promise<void>;
}) {
  const [draft, setDraft] = React.useState(plan);
  const [dirty, setDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [redrafting, setRedrafting] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!dirty) setDraft(plan);
  }, [plan, dirty]);

  const edit = (next: Plan) => {
    setDraft(next);
    setDirty(true);
  };
  const setScene = (i: number, next: Scene) => edit({ ...draft, scenes: draft.scenes.map((s, j) => (j === i ? next : s)) });
  const renumber = (scenes: Scene[]) => scenes.map((s, k) => ({ ...s, id: k + 1 }));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= draft.scenes.length) return;
    const scenes = [...draft.scenes];
    [scenes[i], scenes[j]] = [scenes[j], scenes[i]];
    edit({ ...draft, scenes: renumber(scenes) });
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(prune(draft));
      setDirty(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const redraft = async (i: number) => {
    const note = prompt("What should change in this scene? (optional)", "") ?? null;
    if (note === null) return;
    setRedrafting(i);
    setError(null);
    try {
      await onRedraftScene(i, note);
      setDirty(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRedrafting(null);
    }
  };

  const disabled = !canEdit || locked;

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="sticky top-0 z-10 -mx-1 flex items-center gap-2 bg-card/95 px-1 py-1">
          {dirty ? (
            <>
              <Button size="sm" variant="brand" onClick={() => void save()} disabled={saving || locked}>
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save &amp; re-check
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { setDraft(plan); setDirty(false); }} disabled={saving}>
                <Undo2 className="h-3.5 w-3.5" /> Discard
              </Button>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">{locked ? "Editing is paused while the lesson generates." : "Edit anything; saving re-runs the math checks."}</span>
          )}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => void onRedraftAll()} disabled={disabled || dirty} title="Write the whole storyboard again">
            <RefreshCw className="h-3.5 w-3.5" /> Redraft all
          </Button>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}

      <fieldset disabled={disabled} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="plan-title">Title</Label>
          <Input id="plan-title" value={draft.title} onChange={(e) => edit({ ...draft, title: e.target.value })} className="h-9 font-display text-[15px] font-medium" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="plan-insight">Key insight</Label>
          <Textarea id="plan-insight" value={draft.insight} onChange={(e) => edit({ ...draft, insight: e.target.value })} className="min-h-[52px] text-sm" />
        </div>
        <NotationKey notation={draft.notation} palette={draft.style.palette} onChange={(notation) => edit({ ...draft, notation })} />

        {draft.scenes.map((scene, i) => (
          <div key={i} className="relative">
            <SceneCard
              scene={scene}
              index={i}
              palette={draft.style.palette}
              onChange={(next) => setScene(i, next)}
              onRemove={() => edit({ ...draft, scenes: renumber(draft.scenes.filter((_, j) => j !== i)) })}
              onMove={(dir) => move(i, dir)}
              onRegenerate={canEdit && !dirty ? () => void redraft(i) : undefined}
              regenerating={redrafting === i}
            />
          </div>
        ))}

        <Button
          variant="outline"
          className="w-full border-dashed"
          onClick={() =>
            edit({
              ...draft,
              scenes: [
                ...draft.scenes,
                {
                  id: draft.scenes.length + 1,
                  title: "New scene",
                  goal: "",
                  visual: "",
                  narration: "",
                  equations: [],
                  threeD: false,
                  objects: [],
                  frames: [],
                  look: { glow: false, emphasis: "" },
                  derivation: [],
                  interactive: null,
                  picture: null,
                },
              ],
            })
          }
          disabled={draft.scenes.length >= 12}
        >
          <Plus className="h-4 w-4" /> Add scene
        </Button>
      </fieldset>
    </div>
  );
}
