import { z } from "zod";

const hex = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "expected a hex colour like #22d3ee");

/** The mathematical objects a storyboard can call for (free text is allowed too). */
export const MOBJECT_TYPES = [
  "MathTex", "Text", "Axes", "Graph", "Area", "RiemannSum", "Tangent", "Secant",
  "NumberPlane", "ComplexPlane", "NumberLine", "Vector", "Matrix", "BarChart",
  "ValueTracker", "DecimalNumber", "GlowDot", "Dot", "Line", "DashedLine", "Arrow",
  "Circle", "Arc", "Angle", "RightAngle", "Polygon", "RegularPolygon", "Brace",
  "UnitCircle", "VGroup",
  "ThreeDAxes", "Surface", "SolidOfRevolution", "ParametricCurve3D", "Vector3D",
  "Sphere", "Cube", "Dot3D",
] as const;

/**
 * Beat verbs. The first group maps onto motionkit helpers (the house style and
 * the maths toolkit); the rest are plain Manim animations.
 */
export const ACTIONS = [
  "TitleCard", "Header", "Caption", "Reveal", "PopIn", "Trace", "Track", "Sweep",
  "Derive", "Morph", "Highlight", "Refine", "ApplyMatrix", "ApplyComplex",
  "Focus", "Unfocus", "View", "Orbit", "Outro",
  "Create", "Write", "FadeIn", "FadeOut", "GrowArrow", "Transform",
  "ReplacementTransform", "MoveAlongPath", "Rotate", "Shift", "Scale",
  "Indicate", "Circumscribe", "Flash", "Wait",
] as const;

/** Either a Manim direction constant, a named slot, or an explicit [x, y] point. */
const Position = z.union([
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
  /** LaTeX, a function with its domain ("f(x) = x^2 on [0, 3]"), or a precise spec. */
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
  /** What moves, where to, and why it matters. */
  detail: z.string().optional(),
});

/**
 * How a derivation step follows from the one before it. The checker tests
 * "equals" and "approx" numerically, "limit" when the limit variable can be
 * read, and reports "implies" as not checked: an honest claim is better than
 * a confident wrong one.
 */
export const DERIVATION_RELATIONS = ["start", "equals", "limit", "approx", "implies", "define"] as const;

export const DerivationStep = z.object({
  /** Exact LaTeX shown on screen. May open with "=" to continue the previous line. */
  latex: z.string().min(1),
  relation: z.enum(DERIVATION_RELATIONS).catch("equals"),
  /** One short reason: "expand the square", "cancel h", "let h -> 0". */
  why: z.string().default(""),
});

/** A parameter of an interactive scene, driven by a slider. */
const InteractiveParam = z.object({
  name: z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/, "must be a plain identifier"),
  label: z.string().default(""),
  min: z.number(),
  max: z.number(),
  step: z.number().positive().default(0.1),
  value: z.number(),
});

/**
 * function, riemann, matrix   mathematics, evaluated by lib/interactive.ts
 * descent                     gradient descent on y = expr (AI / optimisation)
 * sort                        a sorting algorithm on `values` (computer science)
 * search                      BFS / DFS on the graph `nodes` + `edges` (computer science)
 * The last three are simulated by lib/sim.ts, once, for the canvas and the video.
 */
export const INTERACTIVE_KINDS = ["function", "riemann", "matrix", "descent", "sort", "search"] as const;

/**
 * The web canvas for a scene: the same mathematics as the video, computed in
 * the browser so a slider updates instantly with no model call and no render.
 * Expressions use plain syntax (a*x^2 + b, sin(k*x)) in x and the params.
 */
export const Interactive = z.object({
  kind: z.enum(INTERACTIVE_KINDS),
  /** y = expr(x, params). Unused for "matrix". */
  expr: z.string().default(""),
  params: z.array(InteractiveParam).max(4).default([]),
  x: z.tuple([z.number(), z.number()]).default([-4, 4]),
  /** Fixed y-range, or null to fit the curve. */
  y: z.tuple([z.number(), z.number()]).nullable().default(null),
  /** "function": mark the point at this x (an expression, usually a param name). */
  point: z.string().default(""),
  tangent: z.boolean().default(false),
  /** "function": secant from the point to point + h, with h this expression. */
  secant: z.string().default(""),
  /** "riemann": interval and rectangle count, as expressions. */
  bounds: z.tuple([z.string(), z.string()]).nullable().default(null),
  n: z.string().default(""),
  /** "matrix": entries a, b, c, d of [[a, b], [c, d]], as expressions. */
  matrix: z.tuple([z.string(), z.string(), z.string(), z.string()]).nullable().default(null),
  /** "descent": learning rate, starting x and step count, as expressions (usually param names). */
  rate: z.string().default(""),
  start: z.string().default(""),
  steps: z.string().default(""),
  /** "sort": bubble | insertion | selection | merge. "search": bfs | dfs. */
  algorithm: z.string().default(""),
  /** "sort": the array to sort (2 to 16 numbers). */
  values: z.array(z.number()).max(16).default([]),
  /** "search": node names, undirected edges, and the start node. */
  nodes: z.array(z.string().min(1).max(12)).max(12).default([]),
  edges: z.array(z.tuple([z.string(), z.string()])).max(30).default([]),
  source: z.string().default(""),
  /** What to try with the controls, in one sentence. */
  prompt: z.string().default(""),
});

/** The simulation fields at their empty values, for specs built in code (one kind uses each). */
export const SIM_DEFAULTS = {
  rate: "",
  start: "",
  steps: "",
  algorithm: "",
  values: [] as number[],
  nodes: [] as string[],
  edges: [] as [string, string][],
  source: "",
};

/** What parsePlan calls a storyboard that came without a title. */
export const UNTITLED = "Untitled visualization";

/** Slate's own drawings (renderer/art/<name>.svg). A picture can only use these. */
export const PROP_NAMES = [
  "apple", "bag", "ball", "battery", "bike", "bird", "boat", "book", "box", "brain", "bulb", "bus", "cactus", "car", "cart",
  "cat", "cell", "chart", "check", "city", "clock", "cloud", "coal", "coin", "database", "document", "dog", "door", "drop",
  "factory", "farm", "fire", "fish", "flag", "flask", "gear", "gift", "globe", "hand", "heart", "heron", "horse", "house", "key", "laptop", "leaf", "lemon",
  "letter", "lock", "lungs", "magnet", "magnifier", "milk", "molecule", "moon", "mountain", "oil", "painting", "pencil", "person",
  "phone", "plane", "plant", "question", "rain", "robot", "rocket", "runner", "school", "sea", "server", "shop", "soap",
  "star", "steamtrain", "sun", "tap", "token", "train", "tree", "trophy", "vase", "windturbine",
] as const;

export const PICTURE_KINDS = [
  "balance", "journey", "throw", "fill", "blocks", "tiles", "fraction", "flow",
  // renderer/atlas.py
  "timeline", "chart", "layers", "compare", "spectrum", "pyramid", "causes", "numberline", "mean", "triangle",
  "bits", "percent", "place", "search", "cipher", "loop", "circuit", "forces", "wave", "daynight", "particles",
  // renderer/diagrams.py
  "diagram",
] as const;

/** Slate's own cutaway drawings (renderer/diagrams.py). Every label and sentence on them is fixed there. */
export const DIAGRAM_NAMES = ["plantcell", "volcano", "river", "circulation", "leaf", "earth", "atom", "moon", "atmosphere", "pond", "computer", "market", "story"] as const;

/**
 * A scene about real things, drawn by the renderer's picturekit from these
 * numbers alone: no model writes code for it. Flat on purpose (one shape for
 * every kind), because that is what small models fill in reliably.
 *
 *   balance   equation "3x + 4 = x + 10"
 *   journey   movers, numbers [duration]
 *   throw     numbers [height, speed, gravity], item
 *   fill      numbers [capacity, start, rate in, rate out]
 *   blocks    numbers [length, width, height]
 *   tiles     equation "(x + 2)(x + 3)"
 *   fraction  equation "1/2 + 2/5"
 *   flow      nodes, links, layout
 *   timeline, chart, layers, compare, spectrum, pyramid, causes, forces   items (see lib/pictures.ts)
 *   numberline, mean, triangle, bits, percent, place, search, cipher, loop, circuit, wave   numbers
 *   daynight, particles   nothing at all
 *   diagram   subject
 */
export const Picture = z.object({
  kind: z.enum(PICTURE_KINDS),
  equation: z.string().max(80).default(""),
  numbers: z.array(z.number()).max(12).default([]),
  /** Rows, events, bars, layers, forces: one shape for all of them. */
  items: z.array(z.object({
    label: z.string().min(1).max(40),
    text: z.string().max(120).default(""),
    text2: z.string().max(60).default(""),
    value: z.number().nullable().default(null),
    value2: z.number().nullable().default(null),
    prop: z.enum(PROP_NAMES).or(z.literal("")).default(""),
  })).max(8).default([]),
  subject: z.enum(DIAGRAM_NAMES).or(z.literal("")).default(""),
  movers: z.array(z.object({
    name: z.string().min(1).max(18),
    prop: z.enum(PROP_NAMES),
    start: z.number(),
    speed: z.number(),
    delay: z.number().min(0).default(0),
  })).max(2).default([]),
  nodes: z.array(z.object({ id: z.string().min(1).max(24), label: z.string().min(1).max(32), prop: z.enum(PROP_NAMES) })).max(8).default([]),
  links: z.array(z.object({
    from: z.string(),
    to: z.string(),
    label: z.string().max(90).default(""),
    /** What travels along the arrow; "" draws a plain dot. */
    carry: z.enum(PROP_NAMES).or(z.literal("")).default(""),
  })).max(10).default([]),
  layout: z.enum(["line", "cycle", "bars", "ring", "stack", "series", "parallel", "both"]).default("line"),
  item: z.enum(PROP_NAMES).or(z.literal("")).default(""),
  unit: z.string().max(24).default(""),
  timeUnit: z.string().max(8).default(""),
});
export type Picture = z.infer<typeof Picture>;

export const Scene = z.object({
  id: z.number().int().positive(),
  title: z.string().default(""),
  goal: z.string().min(1),
  /** The one moving image the scene is built around. */
  visual: z.string().default(""),
  narration: z.string().default(""),
  /** The exact LaTeX the scene shows, in order (derivation steps one per entry). */
  equations: z.array(z.string()).default([]),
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
  /** The scene's argument step by step; every step is also in `equations`. */
  derivation: z.array(DerivationStep).max(10).default([]),
  /** A live, explorable version of the scene's mathematics, where one fits. */
  interactive: Interactive.nullable().default(null),
  /** The scene as a picture of real things, computed from its numbers. Replaces the coded scene. */
  picture: Picture.nullable().default(null),
});

/**
 * One symbol's meaning and colour for the whole video: x is always sky blue, h
 * is always pink. Colour that means the same thing everywhere is what lets a
 * viewer read an equation off the picture.
 */
export const Notation = z.object({
  symbol: z.string().min(1),
  meaning: z.string().default(""),
  color: hex,
});

const Style = z.object({
  background: hex.default("#0f141a"),
  palette: z.array(hex).min(1).default(["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"]),
  font: z.string().default("sans-serif"),
});

/**
 * Version of the scene specification. 1 = before derivation/interactive
 * (saved without the field); coercePlan upgrades older plans on read.
 */
export const SCHEMA_VERSION = 2;

export const Plan = z.object({
  schemaVersion: z.number().int().default(SCHEMA_VERSION),
  title: z.string().min(1),
  story: z.string().min(1),
  /** The central insight in one sentence: what the viewer should walk away with. */
  insight: z.string().default(""),
  notation: z.array(Notation).default([]),
  style: Style.default({
    background: "#0f141a",
    palette: ["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"],
    font: "sans-serif",
  }),
  scenes: z.array(Scene).min(1).max(12),
});

const PRESETS = ["slate", "3blue1brown", "chalkboard", "paper", "neon", "minimal"] as const;
const LEVELS = ["school", "undergrad", "graduate"] as const;
const SPACES = ["auto", "2d", "3d"] as const;
/** How the lesson explains: the learner's choice, threaded through every prompt. */
export const APPROACHES = ["intuition", "derivation", "geometric", "exam"] as const;

export const RenderOptions = z.object({
  aspect: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
  quality: z.enum(["preview", "hd"]).default("preview"),
  seconds: z.number().int().min(5).max(300).default(45),
  // .catch: an outdated value (e.g. a removed preset) falls back instead of failing the request.
  preset: z.enum(PRESETS).catch("slate"),
  /** Who the video is for: sets rigor, notation and pace. */
  level: z.enum(LEVELS).catch("undergrad"),
  /** Let the director choose, or force 2D / 3D scenes. */
  space: z.enum(SPACES).catch("auto"),
  approach: z.enum(APPROACHES).catch("intuition"),
});

export type Plan = z.infer<typeof Plan>;
export type Scene = z.infer<typeof Scene>;
export type DerivationStep = z.infer<typeof DerivationStep>;
export type Interactive = z.infer<typeof Interactive>;
export type InteractiveParam = z.infer<typeof InteractiveParam>;
export type SceneObject = z.infer<typeof SceneObject>;
export type Frame = z.infer<typeof Frame>;
export type Notation = z.infer<typeof Notation>;
export type RenderOptions = z.infer<typeof RenderOptions>;

/** JSON Schema handed to models that support response_format: json_schema. */
export const PLAN_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "story", "insight", "notation", "style", "scenes"],
  properties: {
    title: { type: "string" },
    story: { type: "string", description: "2-3 sentence arc: the question, the key move, the payoff" },
    insight: { type: "string", description: "the one-sentence takeaway" },
    notation: {
      type: "array",
      description: "every symbol that appears, with its meaning and one colour for the whole video",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["symbol", "meaning", "color"],
        properties: {
          symbol: { type: "string", description: "as written in LaTeX, e.g. h or \\theta" },
          meaning: { type: "string" },
          color: { type: "string", description: "hex colour from the palette" },
        },
      },
    },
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
        required: [
          "id", "title", "goal", "visual", "narration", "equations", "threeD", "objects", "frames", "look",
          "derivation", "interactive", "picture",
        ],
        properties: {
          id: { type: "integer" },
          title: { type: "string" },
          goal: { type: "string", description: "what the viewer understands after this scene" },
          visual: { type: "string", description: "the one moving image the scene is built around" },
          narration: { type: "string", description: "one short caption line, max ~14 words" },
          equations: {
            type: "array",
            items: { type: "string" },
            description: "exact LaTeX shown in this scene, in order; derivation steps one per entry",
          },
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
                content: { type: "string", description: "LaTeX, the function and its domain, or a precise spec" },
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
          derivation: {
            type: "array",
            description: "the scene's argument step by step (empty if it has none); each latex also appears in equations",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["latex", "relation", "why"],
              properties: {
                latex: { type: "string", description: "exact LaTeX; may start with = to continue the previous step" },
                relation: { type: "string", enum: [...DERIVATION_RELATIONS], description: "how this step follows from the previous one" },
                why: { type: "string", description: "the reason in a few words, e.g. 'expand the square'" },
              },
            },
          },
          interactive: {
            type: ["object", "null"],
            description: "a live version of this scene's maths for the web canvas, or null when none fits",
            additionalProperties: false,
            required: [
              "kind", "expr", "params", "x", "y", "point", "tangent", "secant", "bounds", "n", "matrix",
              "rate", "start", "steps", "algorithm", "values", "nodes", "edges", "source", "prompt",
            ],
            properties: {
              kind: { type: "string", enum: [...INTERACTIVE_KINDS] },
              expr: { type: "string", description: "plain syntax in x and the params, e.g. a*x^2 + b" },
              params: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["name", "label", "min", "max", "step", "value"],
                  properties: {
                    name: { type: "string" },
                    label: { type: "string" },
                    min: { type: "number" },
                    max: { type: "number" },
                    step: { type: "number" },
                    value: { type: "number" },
                  },
                },
              },
              x: { type: "array", items: { type: "number" }, description: "[xmin, xmax]" },
              y: { type: ["array", "null"], items: { type: "number" }, description: "[ymin, ymax] or null to fit" },
              point: { type: "string", description: "x of the marked point (param name or number), or empty" },
              tangent: { type: "boolean" },
              secant: { type: "string", description: "h of the secant (param name), or empty" },
              bounds: { type: ["array", "null"], items: { type: "string" }, description: "riemann [a, b]" },
              n: { type: "string", description: "riemann rectangle count (param name or number)" },
              matrix: { type: ["array", "null"], items: { type: "string" }, description: "matrix [a, b, c, d]" },
              rate: { type: "string", description: "descent: learning rate (param name or number), else empty" },
              start: { type: "string", description: "descent: starting x (param name or number), else empty" },
              steps: { type: "string", description: "descent: number of steps (param name or number), else empty" },
              algorithm: { type: "string", description: "sort: bubble|insertion|selection|merge; search: bfs|dfs; else empty" },
              values: { type: "array", items: { type: "number" }, description: "sort: 4-12 numbers to sort, else []" },
              nodes: { type: "array", items: { type: "string" }, description: "search: 4-10 short node names, else []" },
              edges: {
                type: "array",
                items: { type: "array", items: { type: "string" } },
                description: "search: undirected edges as [from, to] pairs, else []",
              },
              source: { type: "string", description: "search: the start node, else empty" },
              prompt: { type: "string", description: "what the learner should try, one sentence" },
            },
          },
          picture: {
            type: ["object", "null"],
            description: "the scene as a picture of real things drawn from these numbers, or null",
            additionalProperties: false,
            required: ["kind", "equation", "numbers", "items", "movers", "nodes", "links", "layout", "item", "subject", "unit", "timeUnit"],
            properties: {
              kind: { type: "string", enum: [...PICTURE_KINDS] },
              equation: { type: "string", description: "balance '3x + 4 = x + 10', tiles '(x + 2)(x + 3)', fraction '1/2 + 2/5', else empty" },
              numbers: { type: "array", items: { type: "number" }, description: "journey [duration]; throw [height, speed, gravity]; fill [capacity, start, in, out]; blocks [l, w, h]; else []" },
              items: {
                type: "array",
                description: "timeline, chart, layers, compare, spectrum, pyramid, causes, forces; else []",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["label", "text", "text2", "value", "value2", "prop"],
                  properties: {
                    label: { type: "string", description: "at most 4 words" },
                    text: { type: "string", description: "one short true sentence, or the left side's words in a compare row" },
                    text2: { type: "string", description: "the date as written, the force's direction, or the right side's words in a compare row" },
                    value: { type: ["number", "null"] },
                    value2: { type: ["number", "null"] },
                    prop: { type: "string", enum: [...PROP_NAMES, ""] },
                  },
                },
              },
              movers: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["name", "prop", "start", "speed", "delay"],
                  properties: {
                    name: { type: "string" },
                    prop: { type: "string", enum: [...PROP_NAMES] },
                    start: { type: "number" },
                    speed: { type: "number", description: "negative when travelling back towards 0" },
                    delay: { type: "number", description: "sets off this much later" },
                  },
                },
              },
              nodes: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["id", "label", "prop"],
                  properties: { id: { type: "string" }, label: { type: "string" }, prop: { type: "string", enum: [...PROP_NAMES] } },
                },
              },
              links: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["from", "to", "label", "carry"],
                  properties: {
                    from: { type: "string" },
                    to: { type: "string" },
                    label: { type: "string", description: "what this step does, one short sentence" },
                    carry: { type: "string", enum: [...PROP_NAMES, ""] },
                  },
                },
              },
              layout: { type: "string", enum: ["line", "cycle", "bars", "ring", "stack", "series", "parallel", "both"] },
              item: { type: "string", enum: [...PROP_NAMES, ""] },
              subject: { type: "string", enum: [...DIAGRAM_NAMES, ""] },
              unit: { type: "string" },
              timeUnit: { type: "string" },
            },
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

function coercePlan(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  let p = { ...(raw as Record<string, any>) };

  // Unwrap potential envelope wrappers (e.g. { plan: ... } or { manim_plan: ... })
  for (const key of ["plan", "manim_plan", "storyboard", "response", "data", "output"]) {
    if (p[key] && typeof p[key] === "object" && !Array.isArray(p[key])) {
      p = { ...p, ...p[key] };
    }
  }

  // Handle if raw was an array of scenes directly
  if (Array.isArray(raw)) {
    p = { title: UNTITLED, scenes: raw };
  }

  const style = { ...(p.style ?? {}) };
  style.background = fixColor(style.background) ?? "#0f141a";
  const palette = (Array.isArray(style.palette) ? style.palette : [])
    .map(fixColor)
    .filter(Boolean) as string[];
  style.palette = palette.length ? palette : ["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"];
  style.font = typeof style.font === "string" && style.font ? style.font : "sans-serif";
  p.style = style;

  // Find scenes under any common alias
  let rawScenes = p.scenes ?? p.shots ?? p.steps ?? p.segments ?? p.sections ?? p.storyboard;
  if (!Array.isArray(rawScenes) && typeof rawScenes === "object" && rawScenes !== null) {
    rawScenes = Object.values(rawScenes);
  }
  let scenes: any[] = Array.isArray(rawScenes) ? rawScenes : [];

  // Guarantee at least 1 scene so Zod min(1) never throws
  if (scenes.length === 0) {
    const title = String(p.title ?? "Scene 1").trim() || "Scene 1";
    const narration = String(p.story ?? p.narration ?? "Visual exploration of the topic.").trim();
    scenes = [
      {
        id: 1,
        title,
        goal: narration || "Present the core idea",
        visual: title,
        narration: narration.slice(0, 100),
        threeD: false,
        objects: [
          { id: "main_visual", type: "VGroup", content: title, position: "ORIGIN" }
        ],
        frames: [
          { t: 0, action: "TitleCard", targets: ["main_visual"], duration: 2, detail: "Introduce the scene" }
        ],
        look: { glow: true, emphasis: "" }
      }
    ];
  }

  p.scenes = scenes.map((s: any, i: number) => {
    const scene = { ...(s ?? {}) };
    scene.id = Number.isInteger(scene.id) && scene.id > 0 ? scene.id : i + 1;
    scene.title = String(scene.title ?? "Scene " + scene.id);
    // `||`, not `??`: an emptied editor field arrives as "", which Zod rejects.
    scene.goal = String(scene.goal || scene.title || "Explain the idea");
    scene.visual = String(scene.visual ?? "");
    scene.narration = String(scene.narration ?? "");
    const eqs = Array.isArray(scene.equations) ? scene.equations : Array.isArray(scene.latex) ? scene.latex : [];
    scene.equations = eqs.map((e: unknown) => String(e ?? "").trim()).filter(Boolean).slice(0, 12);
    scene.threeD = scene.threeD === true || scene.threeD === "true" || scene.three_d === true;

    const objects = Array.isArray(scene.objects) ? scene.objects : [];
    scene.objects = objects.map((o: any, j: number) => ({
      id: slug(o?.id, "obj" + (i + 1) + "_" + (j + 1)),
      type: String(o?.type ?? "Text"),
      content: String(o?.content ?? o?.text ?? ""),
      color: fixColor(o?.color),
      position: fixPosition(o?.position),
      scale: Number(o?.scale) > 0 ? Math.min(6, Number(o.scale)) : undefined,
      note: o?.note ? String(o.note) : undefined,
    }));

    const known = new Set(scene.objects.map((o: any) => o.id));
    const frames = Array.isArray(scene.frames) ? scene.frames : [];
    scene.frames = frames.map((f: any, k: number) => ({
      t: Number.isFinite(Number(f?.t)) ? Math.max(0, Number(f.t)) : k,
      action: String(f?.action ?? "FadeIn"),
      targets: (Array.isArray(f?.targets) ? f.targets : f?.target ? [f.target] : [])
        .map((t: unknown) => slug(t, ""))
        .filter((t: string) => known.has(t)),
      duration: Math.min(20, Math.max(0.1, Number(f?.duration) || 1)),
      detail: f?.detail ? String(f.detail) : undefined,
    }));

    const look = scene.look ?? {};
    scene.look = { glow: Boolean(look.glow), emphasis: String(look.emphasis ?? "") };

    // Derivation: steps as objects or bare strings. Every step must also be in
    // `equations`, because that is what the coder puts on screen: the video
    // and the derivation panel then show the same mathematics.
    const rawSteps = Array.isArray(scene.derivation) ? scene.derivation : Array.isArray(scene.steps) ? scene.steps : [];
    scene.derivation = rawSteps
      .map((d: any, k: number) => {
        const latex = String(typeof d === "string" ? d : d?.latex ?? d?.tex ?? "").trim();
        const relation = (DERIVATION_RELATIONS as readonly string[]).includes(d?.relation)
          ? d.relation
          : k === 0
            ? "start"
            : "equals";
        return { latex, relation, why: String(d?.why ?? d?.reason ?? "").slice(0, 160) };
      })
      .filter((d: { latex: string }) => d.latex)
      .slice(0, 10);
    const shown = new Set(scene.equations.map((e: string) => e.replace(/\s+/g, "")));
    for (const d of scene.derivation) {
      if (!shown.has(d.latex.replace(/\s+/g, "")) && scene.equations.length < 12) {
        scene.equations.push(d.latex);
        shown.add(d.latex.replace(/\s+/g, ""));
      }
    }
    scene.interactive = coerceInteractive(scene.interactive);
    scene.picture = coercePicture(scene.picture);
    return scene;
  });

  p.scenes = p.scenes.slice(0, 12);

  // Notation: one colour per symbol. A row without a usable colour gets the
  // next palette colour instead of failing the plan; duplicates are dropped.
  const rawNotation = p.notation ?? p.symbols ?? p.legend ?? p.colorKey;
  const seenSymbols = new Set<string>();
  p.notation = (Array.isArray(rawNotation) ? rawNotation : [])
    .map((n: any, k: number) => ({
      symbol: String(n?.symbol ?? n?.name ?? "").trim(),
      meaning: String(n?.meaning ?? n?.description ?? ""),
      color: fixColor(n?.color) ?? style.palette[k % style.palette.length],
    }))
    .filter((n: { symbol: string }) => {
      if (!n.symbol || seenSymbols.has(n.symbol)) return false;
      seenSymbols.add(n.symbol);
      return true;
    })
    .slice(0, 12);

  p.insight = String(p.insight ?? p.takeaway ?? "").trim();
  p.title = String(p.title ?? "").trim() || UNTITLED;
  p.story = String(p.story ?? "").trim() || `Visual exploration of ${p.title}.`;
  // Older plans (version 1) get the new fields' defaults above; stamp the version.
  p.schemaVersion = SCHEMA_VERSION;
  return p;
}

function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function pair(v: unknown): [number, number] | null {
  if (!Array.isArray(v) || v.length < 2) return null;
  const a = Number(v[0]);
  const b = Number(v[1]);
  return Number.isFinite(a) && Number.isFinite(b) && a < b ? [a, b] : null;
}

/**
 * Normalise a model's interactive spec, or drop it (null). Whether its
 * expressions actually evaluate is checked later (lib/interactive.ts), where a
 * failure is reported instead of silently swallowed.
 */
export function coerceInteractive(raw: any): Interactive | null {
  if (!raw || typeof raw !== "object") return null;
  const kind = String(raw.kind ?? "");
  if (!(INTERACTIVE_KINDS as readonly string[]).includes(kind)) return null;
  const params = (Array.isArray(raw.params) ? raw.params : [])
    .map((q: any) => {
      const name = String(q?.name ?? "").trim();
      const min = num(q?.min, 0);
      const max = num(q?.max, 1);
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name) || !(min < max)) return null;
      const step = num(q?.step, (max - min) / 100) || (max - min) / 100;
      const value = Math.min(max, Math.max(min, num(q?.value, (min + max) / 2)));
      return { name, label: String(q?.label ?? ""), min, max, step: Math.abs(step), value };
    })
    .filter(Boolean)
    .slice(0, 4);
  const strs = (v: unknown, n: number) =>
    Array.isArray(v) && v.length >= n ? (v.slice(0, n).map((s) => String(s ?? "").trim()) as any) : null;
  const parsed = Interactive.safeParse({
    kind,
    expr: String(raw.expr ?? "").trim(),
    params,
    x: pair(raw.x) ?? [-4, 4],
    y: pair(raw.y),
    point: String(raw.point ?? "").trim(),
    tangent: Boolean(raw.tangent),
    secant: String(raw.secant ?? "").trim(),
    bounds: strs(raw.bounds, 2),
    n: String(raw.n ?? "").trim(),
    matrix: strs(raw.matrix, 4),
    rate: String(raw.rate ?? "").trim(),
    start: String(raw.start ?? "").trim(),
    steps: String(raw.steps ?? "").trim(),
    algorithm: String(raw.algorithm ?? "").trim().toLowerCase(),
    values: (Array.isArray(raw.values) ? raw.values : []).map(Number).filter(Number.isFinite).slice(0, 16),
    nodes: (Array.isArray(raw.nodes) ? raw.nodes : []).map((n: unknown) => String(n ?? "").trim().slice(0, 12)).filter(Boolean).slice(0, 12),
    edges: (Array.isArray(raw.edges) ? raw.edges : [])
      .filter((e: unknown) => Array.isArray(e) && e.length >= 2)
      .map((e: unknown[]) => [String(e[0]).trim(), String(e[1]).trim()])
      .slice(0, 30),
    source: String(raw.source ?? "").trim(),
    prompt: String(raw.prompt ?? "").slice(0, 200),
  });
  return parsed.success ? parsed.data : null;
}

/** Everyday words models use for things the art set calls something else. */
const PROP_ALIASES: Record<string, string> = {
  lime: "lemon", detergent: "soap", cacti: "cactus", pony: "horse", town: "city", cities: "city", locomotive: "steamtrain", barn: "farm",
  truck: "car", lorry: "car", van: "car", taxi: "car", vehicle: "car", bicycle: "bike", cyclist: "bike", ship: "boat", aeroplane: "plane",
  airplane: "plane", water: "drop", ocean: "sea", river: "sea", lake: "sea", vapour: "cloud", vapor: "cloud", steam: "cloud", snow: "rain",
  boy: "person", girl: "person", man: "person", woman: "person", child: "person", kid: "person", friend: "person", character: "person", doctor: "person",
  mother: "person", father: "person", user: "person", student: "person", teacher: "person", human: "person", people: "person", customer: "person", computer: "laptop", browser: "laptop",
  money: "coin", bank: "coin", email: "letter", mail: "letter", message: "letter", envelope: "letter", packet: "letter", request: "letter",
  seed: "plant", flower: "plant", glucose: "molecule", sugar: "molecule", oxygen: "molecule", co2: "molecule", gas: "molecule", atom: "molecule",
  file: "document", page: "document", data: "document", paper: "document", search: "magnifier", light: "bulb", idea: "bulb", energy: "battery",
  power: "battery", electricity: "battery", processor: "gear", engine: "gear", process: "gear", machine: "gear", ai: "robot", model: "robot",
  package: "box", parcel: "box", store: "shop", market: "shop", earth: "globe", world: "globe", internet: "globe", network: "globe", soil: "mountain",
  ground: "mountain", rock: "mountain", lung: "lungs", blood: "heart", mind: "brain", chemical: "flask", security: "lock", password: "key",
  time: "clock", goal: "flag", target: "flag", graph: "chart", chloroplast: "cell", home: "house", building: "house", gate: "door", entrance: "door", picture: "painting", canvas: "painting", drawing: "painting",
  pot: "vase", jar: "vase", pen: "pencil", brush: "pencil", paintbrush: "pencil", kitten: "cat", puppy: "dog", present: "gift", surprise: "gift", clouds: "cloud", train_car: "train",
};

export function propName(raw: unknown): (typeof PROP_NAMES)[number] | null {
  const words = String(raw ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ");
  for (const w of [...words].reverse()) {
    for (const v of [w, w.replace(/s$/, "")]) {
      if ((PROP_NAMES as readonly string[]).includes(v)) return v as any;
      if (PROP_ALIASES[v]) return PROP_ALIASES[v] as any;
    }
  }
  return null;
}

/** "Plant cell", "the Earth's layers" -> the drawing's name. */
export function diagramName(raw: unknown): (typeof DIAGRAM_NAMES)[number] | null {
  const s = String(raw ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (!s) return null;
  const exact = DIAGRAM_NAMES.find((d) => d === s);
  if (exact) return exact;
  if (s.includes("cell") && !s.includes("animal")) return "plantcell";
  if (s.includes("volcan")) return "volcano";
  if (/^(an)?atom(s|icstructure|structure)?$/.test(s)) return "atom";
  if (/moonphase|phasesofthemoon|lunarphase/.test(s)) return "moon";
  if (s.includes("atmospher")) return "atmosphere";
  if (/supply.*demand|demand.*supply/.test(s)) return "market";
  if (/storyarc|storymountain|storystructure|plotdiagram/.test(s)) return "story";
  if (s.includes("river")) return "river";
  if (/heart|blood|circulat/.test(s)) return "circulation";
  if (/leaf|photosynth/.test(s)) return "leaf";
  return s.startsWith("earth") ? "earth" : null;
}

/**
 * Normalise a model's picture, or drop it (null). Whether its numbers make a
 * picture that can be drawn is checked later (lib/pictures.ts), where a refusal is reported.
 */
export function coercePicture(raw: any): Picture | null {
  if (!raw || typeof raw !== "object") return null;
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  const text = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  // "box" is what a model picks when it has nothing better. The label often names something there is a drawing of;
  // failing that, a plain badge with its first letter says less than a cardboard box, and nothing wrong.
  const nodeProp = (n: any) => {
    const named = propName(n?.prop);
    return (named && named !== "box" ? named : propName(n?.label)) ?? "token";
  };
  // An item is drawn only as what it is called: a model offers an apple for lemon juice and a boat for Pearl Harbor.
  const itemProp = (x: any) => {
    const called = propName(x?.label ?? x?.name);
    return called && (called === propName(x?.prop) || new RegExp("\\b" + called + "s?\\b", "i").test(String(x?.label ?? x?.name))) ? called : "";
  };
  const nodes = list(raw.nodes)
    .map((n) => ({ id: text(n?.id || n?.label, 24), label: text(n?.label || n?.id, 32), prop: nodeProp(n) }))
    .filter((n) => n.id)
    .slice(0, 8);
  // Models sometimes join nodes by label instead of id.
  const idOf = (v: unknown) => {
    const t = text(v, 32);
    return nodes.find((n) => n.id === t)?.id ?? nodes.find((n) => n.label.toLowerCase() === t.toLowerCase())?.id ?? t;
  };
  // "2,000 mm" and "1.5 billion" are how models write numbers when they forget the field is one.
  const number = (v: unknown): number | null => {
    if (v == null || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, "").match(/-?\d+(\.\d+)?/)?.[0] ?? NaN);
    return Number.isFinite(n) ? n : null;
  };
  const parsed = Picture.safeParse({
    kind: String(raw.kind ?? "").trim().toLowerCase(),
    equation: text(raw.equation, 80),
    numbers: list(raw.numbers).map(Number).filter(Number.isFinite).slice(0, 12),
    items: list(raw.items).slice(0, 8).map((x) => ({
      label: text(x?.label ?? x?.name, 40), text: text(x?.text, 120), text2: text(x?.text2, 60),
      value: number(x?.value), value2: number(x?.value2), prop: itemProp(x),
    })).filter((x) => x.label),
    subject: diagramName(raw.subject) ?? diagramName(raw.item) ?? "",
    movers: list(raw.movers).slice(0, 2).map((m) => ({
      name: text(m?.name, 18) || "It", prop: propName(m?.prop) ?? propName(m?.name) ?? "car",
      start: num(m?.start, 0), speed: num(m?.speed, 0), delay: Math.max(0, num(m?.delay, 0)),
    })),
    nodes,
    links: list(raw.links).slice(0, 10).map((l) => ({
      from: idOf(l?.from), to: idOf(l?.to), label: text(l?.label, 90), carry: propName(l?.carry) ?? "",
    })),
    layout: ["cycle", "bars", "ring", "stack", "series", "parallel", "both"].includes(raw.layout) ? raw.layout : "line",
    item: propName(raw.item) ?? "",
    unit: text(raw.unit, 24),
    timeUnit: text(raw.timeUnit ?? raw.time_unit, 8),
  });
  return parsed.success ? parsed.data : null;
}

/** A title from the request itself, for models that leave it out: "create a short tea story" -> "A short tea story". */
export function titleFrom(request: string): string {
  const line = request.replace(/\s+/g, " ").trim().split(/(?<=[.?!])\s/)[0]
    .replace(/^(please\s+)?(can you\s+|could you\s+)?(create|make|build|generate|draw|show|explain|teach|give)\s+(me\s+)?/i, "")
    .replace(/[.\s]+$/, "");
  const short = line.length <= 70 ? line : line.slice(0, 70).replace(/\s+\S*$/, "") + "…";
  return short.charAt(0).toUpperCase() + short.slice(1);
}

export function parsePlan(raw: unknown): Plan {
  return Plan.parse(coercePlan(raw));
}

/**
 * A plan coming back from the editor: the same repairs as a model reply, so a
 * cleared goal, an object id with a space or a 0s beat never turns a render
 * into "Bad request".
 */
export const LenientPlan = z.preprocess(coercePlan, Plan);

// ---------------------------------------------------------------------------
// Visual review
// ---------------------------------------------------------------------------

/** What the vision critic returns for one scene's contact sheet. */
const CriticScene = z.object({
  scene: z.string(),
  score: z.coerce.number().min(0).max(10).catch(5),
  fix: z.coerce.boolean().catch(false),
  issues: z.array(z.coerce.string()).catch([]),
});

export const CriticReply = z.object({ scenes: z.array(CriticScene).catch([]) });

export const REVIEW_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["scenes"],
  properties: {
    scenes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["scene", "score", "fix", "issues"],
        properties: {
          scene: { type: "string", description: "class name, e.g. Scene2" },
          score: { type: "integer", description: "1-10 overall visual quality" },
          fix: { type: "boolean", description: "true only for concrete defects worth a code change" },
          issues: { type: "array", items: { type: "string" }, description: "specific, fixable defects" },
        },
      },
    },
  },
} as const;

/** Review verdict for one scene: the layout audit and the critic combined. */
export type SceneReview = {
  scene: string;
  /** Critic's 1-10 score, or null when no vision model answered. */
  score: number | null;
  /** Everything the polish pass should fix, audit findings first. */
  issues: string[];
  /** How many of `issues` came from the deterministic layout audit. */
  auditCount: number;
  fix: boolean;
  /** Set by the client after the polish pass. */
  outcome?: "polished" | "kept";
  scoreAfter?: number | null;
};

export type ReviewResult = { scenes: SceneReview[]; model: string | null };
