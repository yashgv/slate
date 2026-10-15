import type { RenderOptions } from "./schema";

export type Preset = {
  label: string;
  background: string;
  /** palette[0] is the lead accent; each entry should mean one thing all video long. */
  palette: string[];
  mood: string;
};

/**
 * Colours are fixed per preset rather than left to the planner: free models
 * pick low-contrast palettes often enough that it is worth taking the choice
 * away. The user can still edit both in the storyboard.
 */
export const PRESETS: Record<RenderOptions["preset"], Preset> = {
  kinema: {
    label: "Kinema",
    background: "#0b0a10",
    palette: ["#ffb347", "#ff5e7e", "#9d7bff", "#3fd8c2"],
    mood: "Cinematic near-black with warm amber, rose, violet and teal light. Confident, modern, glowing accents, generous negative space.",
  },
  "3blue1brown": {
    label: "3Blue1Brown",
    background: "#0e1117",
    palette: ["#58c4dd", "#f7c948", "#fc6255", "#83c167"],
    mood: "Classic maths-explainer look: calm pacing, blue and gold, colour-coded symbols, equations that transform in place.",
  },
  neon: {
    label: "Neon",
    background: "#05010d",
    palette: ["#00f0ff", "#ff2bd6", "#b6ff00", "#ffd60a"],
    mood: "Synthwave: high-chroma strokes on black, lean hard on glow(), GlowDot and sweep(); fast, punchy beats.",
  },
  chalkboard: {
    label: "Chalkboard",
    background: "#17291f",
    palette: ["#f4f1e8", "#f7d774", "#8fd3ff", "#ff9e8a"],
    mood: "Lecture hall chalkboard: off-white chalk strokes, things are drawn with Create/Write as if by hand, little glow.",
  },
  minimal: {
    label: "Minimal",
    background: "#0a0a0a",
    palette: ["#ff6b3d", "#e5e5e5", "#8a8a8a"],
    mood: "Swiss minimal: one accent colour carries every point, thin strokes, lots of empty space, no glow.",
  },
  paper: {
    label: "Paper",
    background: "#f5f1e8",
    palette: ["#1d4ed8", "#b45309", "#be123c", "#047857"],
    mood: "Editorial print on warm paper: dark ink, muted accents, no glow, clean diagrams.",
  },
};

export const presetFor = (p: RenderOptions["preset"]) => PRESETS[p] ?? PRESETS.kinema;
