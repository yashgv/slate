import { z } from "zod";

const hex = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "expected a hex colour like #22d3ee");

export const MOBJECT_TYPES = [
  "Text", "MathTex", "Axes", "NumberPlane", "NumberLine", "BarChart",
  "Graph", "ValueTracker", "DecimalNumber", "GlowDot",
  "Circle", "Square", "Rectangle", "Polygon", "RegularPolygon",
  "Line", "DashedLine", "Arrow", "CurvedArrow", "Vector", "Dot", "Angle", "Brace",
  "Arc", "Sector", "Annulus", "Matrix", "VGroup",
  "ThreeDAxes", "Surface", "Sphere", "Cube", "ParametricFunction",
] as const;

/**
 * Beat verbs. The first group maps onto motionkit helpers (the house style);
 * the rest are plain Manim animations for everything else.
 */
export const ACTIONS = [
  "TitleCard", "Header", "Caption", "Reveal", "PopIn", "Trace", "Track",
  "Morph", "Highlight", "Sweep", "Focus", "Unfocus", "Orbit", "Outro",
  "Create", "Write", "FadeIn", "FadeOut", "DrawBorderThenFill", "GrowArrow",
  "Transform", "ReplacementTransform", "MoveAlongPath", "Rotate", "Shift", "Scale",
  "Indicate", "Circumscribe", "Flash", "Wait",
] as const;

/** Either a Manim direction constant, a named slot, or an explicit [x, y] point. */
export const Position = z.union([
  z.enum([
    "UP", "DOWN", "LEFT", "RIGHT", "ORIGIN", "CENTER",
    "UL", "UR", "DL", "DR", "TOP", "BOTTOM",
  ]),
  z.tuple([z.number(), z.number()]),
  z.string().min(1),
]);

export const SceneObject = z.object({
  id: z.string().min(1).regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "must be a valid python identifier"),
  type: z.enum(MOBJECT_TYPES).or(z.string().min(1)),
  /** Literal text, LaTeX body, or a short spec such as "x_range=[-3,3]". */
  content: z.string().default(""),
  color: hex.optional(),
  position: Position.optional(),
  scale: z.number().positive().max(6).optional(),
  note: z.string().optional(),
});

export const Frame = z.object({
  t: z.number().min(0),
  action: z.enum(ACTIONS).or(z.string().min(1)),
  targets: z.array(z.string()).default([]),
  duration: z.number().min(0.1).max(20).default(1),
  /** Free-form hint, e.g. "to the position of eq2" or "scale 1.4". */
  detail: z.string().optional(),
});

export const Scene = z.object({
  id: z.number().int().positive(),
  title: z.string().default(""),
  goal: z.string().min(1),
  /** The one moving image the scene is built around. */
  visual: z.string().default(""),
  narration: z.string().default(""),
  /** Render with a 3D camera (Studio3DScene). */
  threeD: z.boolean().default(false),
  objects: z.array(SceneObject).default([]),
  frames: z.array(Frame).default([]),
  look: z
    .object({
      glow: z.boolean().default(false),
      emphasis: z.string().default(""),
    })
    .default({ glow: false, emphasis: "" }),
});

export const Style = z.object({
  background: hex.default("#0b1020"),
  palette: z.array(hex).min(1).default(["#22d3ee", "#a78bfa", "#f472b6", "#fbbf24"]),
  font: z.string().default("sans-serif"),
});

export const Plan = z.object({
  title: z.string().min(1),
  story: z.string().min(1),
  style: Style.default({
    background: "#0b1020",
    palette: ["#22d3ee", "#a78bfa", "#f472b6", "#fbbf24"],
    font: "sans-serif",
  }),
  scenes: z.array(Scene).min(1).max(12),
});

export const PRESETS = ["kinema", "3blue1brown", "neon", "chalkboard", "minimal", "paper"] as const;

export const RenderOptions = z.object({
  aspect: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
  quality: z.enum(["preview", "hd"]).default("preview"),
  seconds: z.number().int().min(5).max(300).default(30),
  preset: z.enum(PRESETS).default("kinema"),
});

export type Plan = z.infer<typeof Plan>;
export type Scene = z.infer<typeof Scene>;
export type SceneObject = z.infer<typeof SceneObject>;
export type Frame = z.infer<typeof Frame>;
export type RenderOptions = z.infer<typeof RenderOptions>;

/** JSON Schema handed to models that support response_format: json_schema. */
export const PLAN_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "story", "style", "scenes"],
  properties: {
    title: { type: "string" },
    story: { type: "string", description: "2-3 sentence narrative arc" },
    style: {
      type: "object",
      additionalProperties: false,
      required: ["background", "palette", "font"],
      properties: {
        background: { type: "string", description: "hex colour" },
        palette: { type: "array", items: { type: "string" }, description: "hex colours" },
        font: { type: "string" },
      },
    },
    scenes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "title", "goal", "visual", "narration", "threeD", "objects", "frames", "look"],
        properties: {
          id: { type: "integer" },
          title: { type: "string" },
          goal: { type: "string", description: "what the viewer understands after this scene" },
          visual: { type: "string", description: "the one moving image the scene is built around" },
          narration: { type: "string", description: "one short caption line, max ~14 words" },
          threeD: { type: "boolean" },
          objects: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "type", "content", "color", "position"],
              properties: {
                id: { type: "string" },
                type: { type: "string", enum: [...MOBJECT_TYPES] },
                content: { type: "string" },
                color: { type: "string" },
                position: { type: "string" },
              },
            },
          },
          frames: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["t", "action", "targets", "duration", "detail"],
              properties: {
                t: { type: "number" },
                action: { type: "string", enum: [...ACTIONS] },
                targets: { type: "array", items: { type: "string" } },
                duration: { type: "number" },
                detail: { type: "string", description: "what moves, where to, and why it matters" },
              },
            },
          },
          look: {
            type: "object",
            additionalProperties: false,
            required: ["glow", "emphasis"],
            properties: { glow: { type: "boolean" }, emphasis: { type: "string" } },
          },
        },
      },
    },
  },
} as const;

/**
 * Free endpoints drift from the schema in predictable ways (positions as
 * objects, colours as names, ids as numbers). Normalise before Zod so one
 * cosmetic slip does not throw away an otherwise good plan.
 */
const NAMED_COLORS: Record<string, string> = {
  white: "#ffffff", black: "#000000", red: "#ef4444", green: "#22c55e",
  blue: "#3b82f6", yellow: "#fbbf24", orange: "#fb923c", purple: "#a78bfa",
  pink: "#f472b6", teal: "#2dd4bf", cyan: "#22d3ee", gray: "#9ca3af",
  grey: "#9ca3af", gold: "#fbbf24", maroon: "#be123c",
};

function fixColor(v: unknown): string | undefined {
  if (typeof v !== "string" || !v.trim()) return undefined;
  const s = v.trim();
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s)) return s;
  const named = NAMED_COLORS[s.toLowerCase().replace(/[^a-z]/g, "")];
  if (named) return named;
  if (/^[0-9a-fA-F]{6}$/.test(s)) return "#" + s;
  return undefined;
}

function fixPosition(v: unknown): unknown {
  if (v == null) return undefined;
  if (Array.isArray(v)) {
    const nums = v.map(Number).filter((n) => Number.isFinite(n));
    return nums.length >= 2 ? [nums[0], nums[1]] : undefined;
  }
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    const x = Number(o.x);
    const y = Number(o.y);
    if (Number.isFinite(x) && Number.isFinite(y)) return [x, y];
    return undefined;
  }
  if (typeof v === "string") return v.trim() || undefined;
  return undefined;
}

function slug(v: unknown, fallback: string): string {
  const s = String(v ?? "").trim().replace(/[^A-Za-z0-9_]/g, "_");
  return /^[A-Za-z_]/.test(s) && s.length ? s : fallback;
}

export function coercePlan(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const p = { ...(raw as Record<string, any>) };

  const style = { ...(p.style ?? {}) };
  style.background = fixColor(style.background) ?? "#0b1020";
  const palette = (Array.isArray(style.palette) ? style.palette : [])
    .map(fixColor)
    .filter(Boolean) as string[];
  style.palette = palette.length ? palette : ["#22d3ee", "#a78bfa", "#f472b6", "#fbbf24"];
  style.font = typeof style.font === "string" && style.font ? style.font : "sans-serif";
  p.style = style;

  const scenes = Array.isArray(p.scenes) ? p.scenes : [];
  p.scenes = scenes.map((s: any, i: number) => {
    const scene = { ...(s ?? {}) };
    scene.id = Number.isInteger(scene.id) && scene.id > 0 ? scene.id : i + 1;
    scene.title = String(scene.title ?? "Scene " + scene.id);
    scene.goal = String(scene.goal ?? scene.title ?? "Explain the idea");
    scene.visual = String(scene.visual ?? "");
    scene.narration = String(scene.narration ?? "");
    scene.threeD = scene.threeD === true || scene.threeD === "true" || scene.three_d === true;

    const objects = Array.isArray(scene.objects) ? scene.objects : [];
    scene.objects = objects.map((o: any, j: number) => ({
      id: slug(o?.id, "obj" + (i + 1) + "_" + (j + 1)),
      type: String(o?.type ?? "Text"),
      content: String(o?.content ?? o?.text ?? ""),
      color: fixColor(o?.color),
      position: fixPosition(o?.position),
      scale: Number.isFinite(Number(o?.scale)) ? Number(o.scale) : undefined,
      note: o?.note ? String(o.note) : undefined,
    }));

    const known = new Set(scene.objects.map((o: any) => o.id));
    const frames = Array.isArray(scene.frames) ? scene.frames : [];
    scene.frames = frames.map((f: any, k: number) => ({
      t: Number.isFinite(Number(f?.t)) ? Number(f.t) : k,
      action: String(f?.action ?? "FadeIn"),
      targets: (Array.isArray(f?.targets) ? f.targets : f?.target ? [f.target] : [])
        .map((t: unknown) => slug(t, ""))
        .filter((t: string) => known.has(t)),
      duration: Math.min(20, Math.max(0.1, Number(f?.duration) || 1)),
      detail: f?.detail ? String(f.detail) : undefined,
    }));

    const look = scene.look ?? {};
    scene.look = { glow: Boolean(look.glow), emphasis: String(look.emphasis ?? "") };
    return scene;
  });

  p.title = String(p.title ?? "").trim() || "Untitled visualization";
  p.story = String(p.story ?? "").trim() || `Visual exploration of ${p.title}.`;
  return p;
}

export function parsePlan(raw: unknown): Plan {
  return Plan.parse(coercePlan(raw));
}
