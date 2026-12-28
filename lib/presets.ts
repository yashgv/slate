import type { RenderOptions } from "./schema";

export type Preset = {
  label: string;
  background: string;
  /** palette[0] is the lead accent; each entry should mean one thing all video long. */
  palette: string[];
  mood: string;
};

/**
 * Colours are fixed per preset rather than left to the planner: models pick
 * low-contrast or clashing palettes often enough that it is worth taking the
 * choice away. Each palette has four hues that stay distinct from each other
 * and from the background, because in a maths video every colour carries a
 * meaning (x, h, the area, the tangent). The user can still edit them.
 */
export const PRESETS: Record<RenderOptions["preset"], Preset> = {
  slate: {
    label: "Slate",
    // The brand's own colours; motionkit draws this background flat (no glow, no vignette).
    background: "#152c2e",
    palette: ["#ffcb1f", "#7ccbea", "#ff8a70", "#4fc68d"],
    mood: "Flat slate with bold yellow, sky, coral and green. Solid shapes, thick clean strokes, no glow and no gradients, generous empty space.",
  },
  "3blue1brown": {
    label: "3Blue1Brown",
    background: "#0e1117",
    palette: ["#58c4dd", "#f7c948", "#fc6255", "#83c167"],
    mood: "Classic maths-explainer look: calm pacing, blue and gold, colour-coded symbols, equations that transform in place.",
  },
  chalkboard: {
    label: "Chalkboard",
    background: "#17291f",
    palette: ["#f4f1e8", "#f7d774", "#8fd3ff", "#ff9e8a"],
    mood: "Lecture-hall chalkboard: off-white chalk strokes, things are drawn with Create/Write as if by hand, little glow.",
  },
  paper: {
    label: "Textbook",
    background: "#f5f1e8",
    palette: ["#1d4ed8", "#b45309", "#be123c", "#047857"],
    mood: "Printed textbook on warm paper: dark ink, muted accents, no glow, precise diagrams.",
  },
  neon: {
    label: "Neon",
    background: "#05010d",
    palette: ["#00f0ff", "#ff2bd6", "#b6ff00", "#ffd60a"],
    mood: "High-chroma strokes on black; lean on glow(), GlowDot and sweep(); fast, punchy beats.",
  },
  minimal: {
    label: "Minimal",
    background: "#0a0a0a",
    palette: ["#ff6b3d", "#e5e5e5", "#8a8a8a", "#5eead4"],
    mood: "Swiss minimal: one accent colour carries every point, thin strokes, lots of empty space, no glow.",
  },
};

export const presetFor = (p: RenderOptions["preset"]) => PRESETS[p] ?? PRESETS.slate;

/** How the lesson explains, chosen by the learner. Shared by the enhancer, the planner and the tutor. */
export const APPROACH_BRIEF: Record<RenderOptions["approach"], { label: string; hint: string; brief: string }> = {
  intuition: {
    label: "Intuition first",
    hint: "The picture and the idea, then the formula",
    brief: "Intuition first: lead with the picture and the idea behind it; formulas confirm what the picture already showed.",
  },
  derivation: {
    label: "Step-by-step",
    hint: "Every algebraic step, each one justified",
    brief: "Step-by-step derivation: the heart of the lesson is a derivation in small, justified steps (fill `derivation` carefully, every step with its reason); the visuals illustrate each step.",
  },
  geometric: {
    label: "Geometric",
    hint: "Shapes, areas and transformations carry the argument",
    brief: "Geometric: the argument is carried by shapes, areas, lengths and transformations; algebra only names what the geometry shows.",
  },
  exam: {
    label: "Exam prep",
    hint: "Method, worked example, common traps",
    brief: "Exam preparation: state the method, work one typical exam question fully with exact numbers, and point out the most common mistake and how to avoid it.",
  },
};

/** How rigorous and how fast, per audience. Shared by the enhancer and the planner. */
export const LEVEL_BRIEF: Record<RenderOptions["level"], string> = {
  school:
    "High-school audience. Build intuition before symbols, use concrete numbers, define every term, avoid notation beyond algebra and basic calculus, and let each idea breathe.",
  undergrad:
    "University audience comfortable with calculus and linear algebra. Standard notation, a real derivation where it earns its place, intuition first and rigor right after.",
  graduate:
    "Advanced audience. Precise definitions and full notation, state assumptions, move quickly through basics and spend the time on the subtle step.",
};
