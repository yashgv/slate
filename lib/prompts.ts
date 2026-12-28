import { classify, plannerContext } from "./domains";
import { strays, wantedKinds } from "./pictures";
import { APPROACH_BRIEF, LEVEL_BRIEF, presetFor } from "./presets";
import { coercePicture, DIAGRAM_NAMES, PICTURE_KINDS, PROP_NAMES, type Plan, type RenderOptions } from "./schema";

/**
 * The first choice for a scene: real things, drawn by the renderer from numbers
 * (lib/pictures.ts, renderer/picturekit.py). No code is written for them, so
 * they render first time, in seconds, and cannot be wrong about their numbers.
 */
const PICTURES = [
  "PICTURES FIRST (`picture`, per scene; null when none fits)",
  "Whenever a scene can be about real things, fill `picture`: Slate draws it with its own artwork and works out every number. A picture scene needs only id, title, goal, narration and picture; leave visual '', and equations, objects, frames, derivation as [] and interactive null. Unused picture fields are '' or [].",
  "",
  "CHOOSE BY WHAT THE LEARNER HAS TO SEE",
  "- WHEN things happened, in what order -> timeline. items 5 to 7, spread from the first to the last: {label, value: the year as a number (BC is negative), text2: the date as written 'June 1944', text: one sentence}. Everything in an item's text happened on that item's date: something from another day is its own item, or left out.",
  "- HOW MUCH, how it changed over the years -> chart. items: {label, value}. When the labels are years ('1800', '1900', …) it is drawn as a line through time. unit 'billion people'.",
  "- WHAT IS IT MADE OF, layers, levels of depth -> layers. items from the outside in (layout 'ring') or from the top down (layout 'stack'): {label, value: thickness, text}. unit 'km'. Leave every value null if the layers have no thickness.",
  "- HOW DO TWO THINGS DIFFER, before and after, for and against -> compare. nodes: exactly 2 [{id, label, prop}]; items 3 to 5 rows: {label: what is compared ('Rain a year'), text: the first one's words, text2: the second one's words, value and value2: both numbers if it is an amount}.",
  "- WHERE does each thing sit on a SCALE (pH, temperature, hardness, loudness) -> spectrum. numbers [lowest, highest] ([0, 14] for pH), items 4 to 7: {label, value, prop}.",
  "- WHO IS ON TOP, few above many: society, power, food pyramids -> pyramid. items 3 to 6 from the top down: {label, text}.",
  "- WHY DID IT HAPPEN, a past event with long-term causes and a trigger -> causes. Never for a natural or everyday process: it ends in an explosion. items in this order: 2 to 5 long-term causes, then the ONE event that triggered it, then the result. Each {label: at most 3 words, text}.",
  "- WHAT PUSHES OR PULLS on something -> forces. item: the object; items: {label, value: newtons, text2: 'up' | 'down' | 'left' | 'right', text: one sentence}.",
  "- WAVES, sound, light: height and frequency -> wave. numbers [amplitude, frequency, new amplitude, new frequency].",
  "- ELECTRIC CIRCUITS -> circuit. layout 'series', 'parallel' or 'both', numbers [bulbs, 2 or 3].",
  "- DAY AND NIGHT -> daynight. SOLIDS, LIQUIDS AND GASES -> particles. Nothing else to fill in.",
  "- A drawing Slate already has -> diagram. subject: plantcell, volcano, river (source to mouth), circulation (heart and blood), leaf (photosynthesis), earth (its layers), atom, moon (its phases), atmosphere (its layers), pond (a food chain), computer (what is inside), market (supply and demand set a price), story (rising action, climax).",
  "- AVERAGES -> mean. numbers: 3 to 6 whole amounts whose mean is a whole number.",
  "- PERCENT OF AN AMOUNT -> percent. numbers [the amount, the percent]. PLACE VALUE -> place. numbers [347], up to 999.",
  "- NEGATIVE NUMBERS, adding and taking away on a line -> numberline. equation '3 - 7'.",
  "- ANGLES IN A TRIANGLE -> triangle. numbers: two angles.",
  "- BINARY -> bits. numbers [13]. SEARCHING a list -> search. LOOPS in a program -> loop, numbers [times], item what it draws. SECRET CODES -> cipher, equation 'HELLO', numbers [shift].",
  "- A LINEAR EQUATION -> balance: bags on a scale. equation '3x + 4 = x + 10'. Whole positive numbers, at most 6 of the letter and 20 ones a side, whole-number answer.",
  "- MULTIPLYING BRACKETS -> tiles. equation '(x + 2)(x + 3)' or '(x + 3)^2', numbers 1 to 6.",
  "- FRACTIONS added or taken away -> fraction. equation '1/2 + 2/5', denominators up to 12.",
  "- SPEED, DISTANCE, TIME, when two things meet -> journey. movers [{name, prop, start, speed, delay}] (1 or 2; a negative speed travels back), numbers [duration], unit 'km', timeUnit 'h'.",
  "- THROWN UP OR DROPPED -> throw. numbers [height, upward speed, gravity 10], item 'ball', unit 'm'.",
  "- A STEADY RATE, filling or emptying -> fill. numbers [capacity, start, rate in, rate out], unit 'litres', timeUnit 'min'.",
  "- VOLUME -> blocks. numbers [length, width, height], each 1 to 6, unit 'cm'.",
  "- ONLY IF NOTHING ABOVE FITS: something passes from one place to the next (a message, energy, money, goods) -> flow. nodes 3 to 6 [{id, label, prop}] (label at most 3 words); links in the order they happen [{from, to, label, carry}], label under 12 words. layout 'cycle' if it comes back to the start.",
  "",
  "RULES FOR PICTURES",
  "- At most ONE flow in a lesson. If you are about to write a second flow, a flow whose nodes are ideas rather than things, or token on most nodes, choose again from the list.",
  "- Every scene shows a different picture. One strong picture beats four weak ones: 1 to 3 scenes is right.",
  "- Every prop, item and carry is one of: " + PROP_NAMES.join(", ") + ".",
  "- A person or a named character is always person (robot, cat or dog when that is what they are). box is only a real parcel. When nothing listed fits, leave an item's prop '' and use token for a node.",
  "- Say only what is true, and only dates and amounts you are sure of. If unsure of a number, leave it out or choose a row you are sure of. Every item needs its text: that is what the viewer reads.",
  "- Text is read by a school class: one plain sentence, under 14 words, no jargon that has not been explained.",
  "Example, 'causes of the french revolution' style briefs: one causes picture, then one timeline. 'compare X and Y': one compare picture, then a chart if there is an amount worth seeing.",
];

/** Frame size per aspect: the renderer writes these into manim.cfg. */
const FRAMES: Record<RenderOptions["aspect"], { w: string; h: string; safeX: string; safeY: string; note: string }> = {
  "16:9": { w: "14.2", h: "8", safeX: "6.4", safeY: "3.4", note: "widescreen: diagram on the left, equations on the right" },
  "9:16": { w: "8", h: "14.2", safeX: "3.5", safeY: "6.6", note: "vertical: stack diagram above equations in one narrow column" },
  "1:1": { w: "10", h: "10", safeX: "4.4", safeY: "4.4", note: "square: diagram centred, equations above or below" },
};

const SPACE_BRIEF: Record<RenderOptions["space"], string> = {
  auto: "Use 3D only for scenes whose idea needs depth (surfaces z = f(x, y), solids, vectors in R^3, space curves, rotations); everything else is 2D.",
  "2d": "Every scene is 2D (threeD = false).",
  "3d": "Feature 3D: at least half the scenes are threeD = true, built around a surface, solid, space curve or vectors in R^3. A scene stays 2D only where depth would add nothing.",
};

// ---------------------------------------------------------------------------
// ENHANCER
// ---------------------------------------------------------------------------

export function enhancerSystemPrompt(): string {
  return [
    "You are the head writer of a visual-explanation studio in the tradition of 3Blue1Brown. You turn a short or vague request (mathematics, computer science, AI, physics, data, or any technical idea) into a precise brief for an animated explainer.",
    "",
    "Your job is to find, before anything else:",
    "1. THE QUESTION that makes the topic interesting (a puzzle, a surprise, a 'why is that true?').",
    "2. THE INSIGHT: the single idea that, once seen, makes it obvious. Name it in one sentence.",
    "3. THE PICTURE: the concrete moving image that carries the insight (a secant sliding into a tangent, a square sheared by a matrix, rectangles thinning into an area, a point circling while its shadow traces a sine).",
    "4. A CONCRETE INSTANCE: specific numbers and a specific function to show first (f(x) = x^2 at x = 1, the matrix [[2,1],[0,1]], n = 4 then 8 then 16), before the general statement.",
    "",
    "Then write the brief as a sequence of 3-6 beats: hook question -> concrete example -> the key move animated -> the general result (with the exact formula) -> the takeaway.",
    "",
    "RULES",
    "- Any domain. Mathematics gets exact formulas; algorithms get a small concrete input run step by step; systems and processes get labelled diagrams that move. Use equations only where the idea needs them.",
    "- Never invent facts, numbers, citations or results. If the request is outside what you can explain reliably, explain the part you can and say so in the brief.",
    "- Be correct. State every formula exactly, in LaTeX. Every number you give must be right; if unsure, use a simpler example you are sure of.",
    "- Name exact visuals: which curve, which interval, which point moves where, which colour means what.",
    "- Say which beats need 3D (surfaces, solids, space curves, vectors in R^3) and which are 2D.",
    "- Output ONLY the brief: plain text, under 260 words, no preamble, no markdown fences.",
    "",
    "EXAMPLE",
    "Request: 'derivatives'",
    "Brief: 'Question: how steep is y = x^2 exactly at x = 1, when steepness seems to need two points? Insight: the derivative is the slope that secant lines approach as their two points merge. Beat 1: draw y = x^2 on [0, 3]; mark P = (1, 1). Beat 2: a second point Q = (1 + h, (1 + h)^2) with h = 1.5; the secant PQ (pink) and its slope ((1+h)^2 - 1)/h shown live. Beat 3: animate h from 1.5 to 0.01; the slope readout falls 3.5 -> 2.01 while the secant swings into the tangent. Beat 4: derive ((1+h)^2 - 1)/h = (2h + h^2)/h = 2 + h -> 2, so f'(1) = 2; generalise to f'(x) = 2x. Takeaway: the derivative is the limit of secant slopes. Colours: x sky-blue, h amber, tangent pink. All 2D.'",
  ].join("\n");
}

export function enhancerUserPrompt(opts: {
  rawPrompt: string;
  domainKnowledge?: string;
  options: RenderOptions;
}): string {
  const parts = [
    "REQUEST:",
    opts.rawPrompt.trim() || "(empty: the user may have attached files instead)",
    "",
  ];

  if (opts.domainKnowledge && opts.domainKnowledge.trim()) {
    parts.push(
      "REFERENCE MATERIAL (scraped from the web; use it to get definitions and formulas right, ignore anything off-topic):",
      opts.domainKnowledge.trim(),
      "",
    );
  }

  parts.push(
    "CONSTRAINTS:",
    "- Audience: " + LEVEL_BRIEF[opts.options.level],
    "- Approach: " + APPROACH_BRIEF[opts.options.approach].brief,
    "- Dimensions: " + SPACE_BRIEF[opts.options.space],
    `- Length: ~${opts.options.seconds} seconds. Aspect ratio: ${opts.options.aspect}.`,
    "",
    "Write the brief now.",
  );

  return parts.join("\n");
}

// ---------------------------------------------------------------------------
// PLAN
// ---------------------------------------------------------------------------

export function planSystemPrompt() {
  return [
    "You are the director of a visual-explanation studio in the tradition of 3Blue1Brown. You storyboard explainer videos (mathematics, computer science, AI, physics and other technical ideas) that are rendered with Manim. You direct continuous motion that carries meaning, never a slideshow.",
    "",
    "Output ONLY one JSON object matching the schema. No prose, no markdown fences.",
    "The video is about the BRIEF and nothing else. The examples in these instructions show form, not subject: never storyboard them unless the brief asks for them.",
    "",
    ...PICTURES,
    "",
    "BEFORE YOU STORYBOARD, decide (when the brief is short or vague, this is your job):",
    "- THE QUESTION that makes the topic interesting (a puzzle, a surprise, a 'why is that true?').",
    "- THE INSIGHT: the single idea that makes it obvious once seen (it becomes `insight`).",
    "- THE PICTURE: the concrete moving image that carries the insight (a secant sliding into a tangent, a square sheared by a matrix, rectangles thinning into an area).",
    "- A CONCRETE INSTANCE: specific numbers and a specific function first (f(x) = x^2 at x = 1, the matrix [[2,1],[0,1]], n = 4 then 8 then 16).",
    "Any domain: follow the DOMAIN line in the brief. An algorithm is shown running on a small concrete input; a system as a labelled diagram whose parts move; mathematics with exact formulas. Never invent facts or numbers.",
    "",
    "HOW GREAT MATHS VIDEOS WORK (follow all of these)",
    "1. Open on a question, not a definition. Scene 1's TitleCard poses it, then shows the concrete object it is about.",
    "2. Concrete before abstract: a specific function, matrix or number first (f(x) = x^2 at x = 1), the general statement after.",
    "3. One idea per scene, carried by ONE moving image (`visual`): a tracker sweeping a parameter, a curve being traced, a shape transforming, rectangles subdividing, a plane being sheared, a camera orbiting a surface.",
    "4. Show, then write: the picture moves first, the equation appears beside it and is coloured to match. Derivations go one small step at a time (`equations` lists each step; the action is Derive).",
    "5. Colour is meaning. `notation` gives every symbol one colour for the whole video (x is always the same blue, h always amber). Never reuse a colour for a different meaning.",
    "6. Continuity: objects persist and transform rather than vanish and reappear. Clear the stage only between ideas.",
    "7. End on the payoff: the final scene states the result exactly and ends with an Outro card holding the insight.",
    "",
    "CORRECTNESS (non-negotiable)",
    "- Every formula, value and claim must be mathematically correct. Use examples you can verify by hand.",
    "- `equations` hold valid LaTeX for MathTex (amsmath only): no \\begin{...} environments, no unicode symbols, use \\cdot, \\frac, \\sqrt, \\int, \\sum, \\lim, \\vec, \\hat, \\mathbb. Keep each under ~60 characters.",
    "- Objects that are functions state the function AND the interval in `content` (\"f(x) = x^2 on [0, 3]\"). Axes state their ranges (\"x in [0, 3], y in [0, 9]\") chosen so the interesting part fills the plot.",
    "",
    "3D",
    "- threeD = true only when the third dimension carries the idea: surfaces z = f(x, y), solids of revolution, space curves, vectors and planes in R^3, cross products.",
    "- A 3D scene needs: ThreeDAxes, the Surface/solid/curve, a View beat to a revealing angle, and an Orbit beat so depth reads. Equations stay flat on screen.",
    "- Keep 3D scenes simple and short: at most one surface plus a few curves, points or vectors, and at most ~12 seconds (3D renders far slower than 2D). Never put a whole lesson into one long 3D scene: split it, and keep everything that is flat (axes in the plane, equations, number lines) in 2D scenes.",
    "",
    "BEAT VOCABULARY (frames[].action)",
    "- TitleCard (scene 1 only), Header (section title), Caption (narration subtitle).",
    "- Trace: draw a graph with a dot riding its tip. Track: animate a ValueTracker so live objects follow (tangent sliding, h -> 0, theta growing).",
    "- Refine: Riemann rectangles subdividing. ApplyMatrix: a matrix acts on a grid and vectors. ApplyComplex: a complex function bends the plane.",
    "- Derive: an equation morphs step by step. Morph: one object becomes another. Highlight / Sweep: draw the eye.",
    "- Focus / Unfocus: camera push-in and back (2D). View: move the 3D camera to a new angle. Orbit: circle a 3D scene.",
    "- Reveal / PopIn / Create / Write / FadeIn / FadeOut / Transform / Indicate for everything else. Outro: final takeaway card (last scene only).",
    "",
    "FIELD RULES",
    "- `insight`: the takeaway in one sentence of at most 16 plain words, as you would say it to a 12-year-old. It is the last thing on screen, so it must be true as it stands: no 'entirely', 'always' or 'every' unless that is so. `story`: 2-3 sentences (question, key move, payoff).",
    "- Object ids are python identifiers (axes, f_graph, tangent, eq1, plane, v, surf).",
    "- The rules for objects, frames and equations are for scenes WITHOUT a picture.",
    "- `frames`: `t` = start second, `duration` = seconds, ordered by t. `detail` is REQUIRED and specific: what moves, from where to where, and what it shows mathematically.",
    "- `narration`: ONE line under 14 words, shown as a subtitle.",
    "- Scene lengths should add up to roughly the requested duration.",
    "",
    "DERIVATION (`derivation`, per scene; [] when the scene has no argument)",
    "- The scene's reasoning as a chain of steps. Each step's `latex` is exactly one entry of `equations` (same string).",
    "- `relation` says how a step follows from the one before: start (first step), equals (same value, rewritten), limit (a limit is taken; name it in `why`, e.g. 'let h \\\\to 0'), approx, implies (a new statement follows), define (introduces f(x) = ...).",
    "- A step may begin with '=' to continue the previous expression (\"= 2 + h\"). `why` names the move in a few words: 'expand the square', 'cancel h'.",
    "- Every step is tested numerically before the lesson is shown: an 'equals' step must really equal the previous one.",
    "",
    "INTERACTIVE (`interactive`, per scene; null when nothing fits)",
    "- A small live model of the scene's mathematics the learner can play with in the browser. Use it where moving a parameter shows the idea: a point sliding along a curve with its tangent, a secant with h shrinking, a coefficient reshaping a graph, Riemann rectangles multiplying, a 2x2 matrix acting on the plane.",
    "- kind 'function': expr is y in terms of x and the params (plain syntax: a*x^2 + b, sin(k*x), exp(-x^2/2)); point = the param giving the marked x; tangent true/false; secant = the param giving h ('' if none).",
    "- kind 'riemann': expr, bounds ['0', '2'], n = the param giving the rectangle count (min 1, max 64, step 1).",
    "- kind 'matrix': matrix [a, b, c, d] as numbers or param names; expr ''.",
    "- kind 'descent' (optimisation, machine learning): expr is the loss y in x; params for the learning rate (e.g. eta 0.05..2), the start (x0) and optionally steps; rate/start/steps name those params (or are numbers). Set y to a fixed range that holds the curve.",
    "- kind 'sort' (algorithms): algorithm one of bubble, insertion, selection, merge; values 6-10 small positive integers to sort; expr '' and no params.",
    "- kind 'search' (graphs): algorithm bfs or dfs; nodes 5-8 one-letter names; edges as [u, v] pairs (undirected, connected); source the start node; expr '' and no params.",
    "- For other kinds, leave rate, start, steps, algorithm, source as '' and values, nodes, edges as [].",
    "- 1-3 params, each {name, label, min, max, step, value}; names are plain identifiers, never x. x is [xmin, xmax]; y null to fit. `prompt`: one sentence telling the learner what to try.",
    "- It must show the same function, numbers and interval as the scene itself.",
  ].join("\n");
}

/** One finished picture of each kind a request can call for: a small model copies a shape far better than it follows a description. */
const EXAMPLES: Partial<Record<string, object>> = {
  timeline: { title: "How people learned to fly", picture: { kind: "timeline", items: [
    { label: "First balloon flight", value: 1783, text2: "Nov 1783", text: "Two men float over Paris in a hot-air balloon." },
    { label: "First aeroplane", value: 1903, text2: "Dec 1903", text: "The Wright brothers fly for twelve seconds." },
    { label: "Across the Channel", value: 1909, text2: "July 1909", text: "Louis Bleriot flies from France to England." },
    { label: "Alone over the Atlantic", value: 1927, text2: "May 1927", text: "Charles Lindbergh flies from New York to Paris." },
    { label: "First jet airliner", value: 1952, text2: "May 1952", text: "The Comet starts carrying passengers." }] } },
  causes: { title: "Why the Titanic was lost", picture: { kind: "causes", items: [
    { label: "High speed", text: "The ship was going fast through icy water." }, { label: "Warnings missed", text: "Not every ice warning reached the bridge." },
    { label: "Too few lifeboats", text: "There were boats for about half the people." }, { label: "Hits an iceberg", text: "Late on 14 April 1912, ice opens the hull." },
    { label: "The ship sinks", text: "About 1,500 people died." }] } },
  compare: { title: "Earth and the Moon", picture: { kind: "compare", nodes: [{ id: "earth", label: "Earth", prop: "earth" }, { id: "moon", label: "Moon", prop: "moon" }], unit: "", items: [
    { label: "Gravity", text: "9.8 N/kg", text2: "1.6 N/kg", value: 9.8, value2: 1.6 }, { label: "Air", text: "Thick enough to breathe", text2: "Almost none" }, { label: "Water", text: "Oceans", text2: "Only ice" }] } },
  chart: { title: "How high the mountains are", picture: { kind: "chart", unit: "m", items: [{ label: "Everest", value: 8849 }, { label: "Mont Blanc", value: 4806 }, { label: "Ben Nevis", value: 1345 }] } },
  pyramid: { title: "Who eats whom", picture: { kind: "pyramid", items: [{ label: "Hawk", text: "One hawk needs many snakes to live on." }, { label: "Snakes", text: "Each snake eats many mice." }, { label: "Mice", text: "They feed on the plants." }, { label: "Grass", text: "It makes its own food from sunlight." }] } },
  layers: { title: "Layers of a rainforest", picture: { kind: "layers", layout: "stack", items: [{ label: "Emergent layer", value: null, text: "The tallest trees stand above the rest." }, { label: "Canopy", value: null, text: "A roof of leaves catches most of the light." }, { label: "Understorey", value: null, text: "Young trees wait in the shade." }, { label: "Forest floor", value: null, text: "Dark and damp: dead leaves rot quickly." }] } },
  spectrum: { title: "How loud is it?", picture: { kind: "spectrum", numbers: [0, 120], unit: "Loudness in decibels", items: [{ label: "Whisper", value: 30 }, { label: "Talking", value: 60 }, { label: "Vacuum cleaner", value: 75 }, { label: "Rock concert", value: 110 }] } },
  forces: { title: "Falling at a steady speed", picture: { kind: "forces", item: "person", unit: "N", items: [{ label: "Weight", value: 800, text2: "down", text: "Gravity pulls the skydiver down." }, { label: "Air resistance", value: 800, text2: "up", text: "The air pushes back just as hard." }] } },
  throw: { title: "A ball thrown straight up", picture: { kind: "throw", numbers: [2, 12, 10], item: "ball", unit: "m" } },
};

/** Ask for one picture and nothing else, when a storyboard came back without the one the request calls for. */
export function picturePrompt(kind: string, request: string, options: RenderOptions): { system: string; user: string } | null {
  if (!EXAMPLES[kind]) return null;
  return {
    system: [
      "You fill in ONE picture for a school video. A program draws it; you supply the facts.",
      "THE PICTURE: " + guideTo(kind),
      "FACTS: write only what a school textbook says. Use only dates and amounts you are certain of, and leave out an item you are unsure of. Every sentence is plain, complete and under 14 words.",
      "`prop` is '' or one of: " + PROP_NAMES.join(", ") + ".",
      "Answer with JSON only, in exactly this shape. The example is about something else; do not reuse its content:",
      JSON.stringify(EXAMPLES[kind]),
    ].join("\n"),
    user: "THE REQUEST: " + request.trim() + "\nAudience: " + LEVEL_BRIEF[options.level] + "\nReturn {title, picture} now.",
  };
}

/**
 * Asked when a storyboard came back with nothing in it that can be drawn. Only
 * the pictures are asked for, so a small model cannot lose them among the rest.
 */
export function anyPicturePrompt(request: string, options: RenderOptions): { system: string; user: string } {
  return {
    system: [
      "You choose the pictures for a short school video and fill them in. A program draws them; you supply the facts.",
      "Ask yourself what the learner has to SEE to understand this. Then choose ONE picture, or two different ones, from this list:",
      ...PICTURES.filter((l) => l.startsWith("- ") && l.includes("-> ") && fits(request, l)),
      "",
      "HOW TO CHOOSE: " + (fits(request, "-> causes") ? "why a past event happened -> causes. " : "") + "How something works, step by step -> flow, with real things as nodes and a full sentence on every link. Two things, or before and after -> compare. What it is made of -> layers. Amounts -> chart. Do not bend a topic into a picture that says something untrue.",
      "FACTS: write only what a school textbook says. Use only dates and amounts you are certain of. Every sentence is plain, complete and under 14 words.",
      "Every prop and carry is one of: " + PROP_NAMES.join(", ") + ". Use '' for an item and token for a node when none of them is the thing itself. Most nodes of a flow must be things on that list.",
      "Answer with JSON only: {\"insight\": the takeaway in at most 16 plain words, \"scenes\": [{\"title\", \"narration\": one opening sentence, \"picture\"}]}. Two examples of a scene, about other topics; do not reuse their content:",
      JSON.stringify(EXAMPLES[fits(request, "-> causes") ? "causes" : "compare"]),
      JSON.stringify(FLOW_EXAMPLE),
    ].join("\n"),
    user: "THE REQUEST: " + request.trim() + "\nAudience: " + LEVEL_BRIEF[options.level] + "\nReturn {insight, scenes} now.",
  };
}
const FLOW_EXAMPLE = { title: "How a letter gets to you", narration: "A letter changes hands four times.", picture: { kind: "flow", layout: "line",
  nodes: [{ id: "a", label: "Your friend", prop: "person" }, { id: "b", label: "Sorting office", prop: "factory" }, { id: "c", label: "Van", prop: "car" }, { id: "d", label: "Your house", prop: "house" }],
  links: [{ from: "a", to: "b", label: "It is posted and taken to be sorted.", carry: "letter" }, { from: "b", to: "c", label: "Letters for your town go in one van.", carry: "letter" }, { from: "c", to: "d", label: "The driver brings it to your door.", carry: "letter" }] } };

/** A line of the guide worth offering for this request: a small model takes whatever it is offered. */
function fits(request: string, line: string): boolean {
  const named = PICTURE_KINDS.filter((k) => new RegExp("-> " + k + "\\b").test(line));
  return named.some((kind) => (kind === "diagram" ? DIAGRAM_NAMES : [""]).some((subject) => {
    const p = coercePicture({ kind, subject });
    return !p || !strays(request, p);
  }));
}

/** The labels of the example, to notice a reply that only copies it. */
export const exampleLabels = (kind: string): string[] => ((EXAMPLES[kind] as any)?.picture.items ?? []).map((x: any) => x.label);

/** The guide's own line for a kind of picture, repeated next to a request that calls for it. */
const guideTo = (kind: string) => PICTURES.find((l) => l.startsWith("- ") && l.includes("-> " + kind + "."))?.slice(2);

export function planUserPrompt(opts: { prompt: string; options: RenderOptions; attachmentNote?: string; reference?: string }) {
  const { prompt, options } = opts;
  const sceneBudget = Math.max(2, Math.min(8, Math.round(options.seconds / 12)));
  const preset = presetFor(options.preset);
  const frame = FRAMES[options.aspect];
  return [
    "BRIEF:",
    prompt.trim() || "(no text brief - work from the attachments)",
    "",
    opts.attachmentNote ? "ATTACHMENTS: " + opts.attachmentNote + " (if they contain a problem, a proof or a figure, explain exactly that)\n" : "",
    opts.reference?.trim()
      ? "REFERENCE MATERIAL (scraped from the web; use it to get definitions and formulas right, ignore anything off-topic):\n" + opts.reference.trim() + "\n"
      : "",
    // The deterministic reading of the request (lib/domains.ts): domain, concept and the approach to lead with.
    "DOMAIN: " + plannerContext(classify(prompt + " " + (opts.attachmentNote ?? ""))),
    "",
    ...wantedKinds(prompt).flatMap((kind, i) => [(i ? "ALSO FITS: " : "THIS BRIEF CALLS FOR THIS PICTURE (use it in scene 1, every item filled in): ") + guideTo(kind)]),
    "CONSTRAINTS:",
    "- Audience: " + LEVEL_BRIEF[options.level],
    "- Approach: " + APPROACH_BRIEF[options.approach].brief,
    "- Dimensions: " + SPACE_BRIEF[options.space],
    "- Length: about " + options.seconds + " seconds total, in roughly " + sceneBudget + " scenes.",
    "- Aspect ratio: " + options.aspect + " (" + frame.note + ").",
    "- Look: " + preset.mood,
    "- style.background must be " + preset.background + " and style.palette must be [" + preset.palette.join(", ") + "]. Notation colours come from this palette.",
    "",
    "Return the JSON plan now.",
  ]
    .filter(Boolean)
    .join("\n");
}

// ---------------------------------------------------------------------------
// CODE
// ---------------------------------------------------------------------------

/** The toolkit contract, shared by the coder, repair and polish prompts. */
const MOTIONKIT_API = [
  "MOTIONKIT (the house toolkit - `from motionkit import *`). Prefer these over hand-built equivalents: they are tested, styled, and computed from your functions.",
  "Module level:",
  "  set_theme(background, palette)      call once, right after the imports",
  "  accent(i) -> colour                 palette colour i (cycles)",
  "  tex(latex, {\"x\": accent(0)}) -> MathTex   colour-coded maths that never crashes (falls back to uncoloured)",
  "  glow(mob, color=None, strength=1) -> VGroup(halo, mob)      GlowDot(point, color=None)   dot with a soft halo",
  "  prop(name, height=1.0) -> a ready SVG drawing, for real things. Names: " + PROP_NAMES.join(" ") + ". Never draw these from circles and lines.",
  "  pill(text, color) -> VGroup         rounded tag         tag(mob, text, direction=UP) -> label + leader line",
  "  pop_in(mob) / rise_in(mob) -> Animation   springy grow / drift-up fade; use inside self.play",
  "  live_number(tracker, decimals=2) -> DecimalNumber     live_value(lambda: expr, decimals=2) -> DecimalNumber that always shows expr",
  "MATHS 2D:",
  "  plane_axes(x_range=(-4,4,1), y_range=(-3,3,1), width=None, height=None, labels=(\"x\",\"y\"), numbers=False, grid=False) -> Axes   sized to the safe area; position with .to_edge(LEFT)",
  "  plot_in(axes, f, x_range=None, color=None) -> VGroup   y=f(x) clipped to the axes and split at poles. USE THIS, not axes.plot",
  "  slope(f, x) -> float                numerical derivative",
  "  tangent_line(axes, f, x, length=3, color=None) -> Line          live_tangent(axes, f, x_tracker, length=3) -> VGroup(line, dot)   follows the tracker",
  "  secant_line(axes, f, x, h_tracker, color=None) -> VGroup(line, P, Q)   animate h toward 0 and it becomes the tangent",
  "  riemann(axes, f, a, b, n, sample=\"left\") -> VGroup of rectangles      area_under(axes, f, a, b, color=None, g=None) -> shaded area (between f and g if given)",
  "  live_plot(axes, lambda x: expr_using_trackers, x_range=None, color=None)   a graph redrawn every frame (parameter sweeps, partial sums)",
  "  label_at(point, text, direction=UR, color=None)   maths label beside axes.c2p(...) or a mobject",
  "  brace_label(mob, text, direction=DOWN)    angle_mark(line1, line2, text=None)   right_angle(line1, line2)   (lines share an endpoint)",
  "  vector(plane_or_axes, (x, y), color=None, text=None) -> VGroup(arrow, label)    grid_plane() -> NumberPlane    basis_vectors(plane) -> VGroup(i_hat, j_hat)",
  "  complex_plane() -> ComplexPlane at unit scale     trig_circle(theta_tracker, radius=2.0) -> unit circle with radius, angle arc, cos (accent 0) and sin (accent 1) projections",
  "MATHS 3D (inside Studio3DScene):",
  "  axes3d(x_range, y_range, z_range, size=6.0, labels=True) -> ThreeDAxes",
  "  surface_plot(axes, lambda x, y: z, x_range=None, y_range=None, resolution=18) -> Surface coloured by height",
  "  revolve(axes, f, a, b) -> solid of revolution about the x-axis    curve3d(axes, lambda t: (x, y, z), t_range=(0, 2*PI)) -> space curve",
  "  vector3d(axes, (x, y, z), color=None) -> Arrow3D       point3d(axes, (x, y, z), color=None) -> Dot3D",
  "Scene bases: class SceneN(StudioScene) for 2D, class SceneN(Studio3DScene) for 3D (starts at a 3D viewpoint: phi=62, theta=-50).",
  "  They paint the backdrop and fade everything out automatically at the end (never add your own final FadeOut).",
  "Scene methods (each one plays its own animation):",
  "  self.title_card(title, subtitle=None)   opener that glides into the header (scene 1)",
  "  self.header(text)        section title, top-left        self.caption(text)   subtitle in the bottom band",
  "  self.reveal(*mobs)       staggered entrance             self.clear_stage(keep=())   fade out all but the header",
  "  self.trace(axes, f, x_range=None, color=None, run_time=3) -> graph   draws y=f(x) (clipped to the axes) with a riding GlowDot",
  "  self.derive(step1, step2, ..., colors=NOTATION, at=None) -> MathTex   writes then morphs a derivation step by step; step1 may be an equation already on screen",
  "  self.refine(axes, f, a, b, ns=(4, 8, 16, 32)) -> rectangles   Riemann sums subdividing in place",
  "  self.apply_matrix([[a, b], [c, d]], plane, *mobs)   transforms the plane and the given vectors/shapes together (leaves a ghost grid)",
  "  self.apply_complex(lambda z: z**2, plane)   bends a complex_plane() through a complex function",
  "  self.morph(src, target) -> target   self.highlight(mob, color=None, label=None)   self.sweep(mob)",
  "  self.focus(mob, zoom=2.0) / self.unfocus()   camera push-in and back; always pair them",
  "  self.pin(mob) -> mob     3D: keep an equation/label flat on screen (call before animating it in). No-op in 2D",
  "  self.view(phi=None, theta=None, zoom=None)   3D: glide the camera, angles in degrees     self.orbit(seconds=4, rate=0.2)   3D: circle the scene",
  "  self.outro(takeaway, subtitle=None)   final takeaway card; last scene only",
  "  self.fit(mob)            scale down to fit the frame",
].join("\n");

/** Exemplars: complete scenes at the quality bar, each rendered and checked. */
const CALCULUS_EXEMPLAR = String.raw`from manim import *
from motionkit import *
import numpy as np
import math

set_theme(background="#0f141a", palette=["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"])
# Notation: one colour per symbol for the whole video (from the storyboard).
X, H, TAN = accent(0), accent(1), accent(2)
NOTATION = {"x": X, "h": H}

f = lambda x: x ** 2


class Scene1(StudioScene):
    def construct(self):
        self.title_card("What is a derivative?", "steepness, one point at a time")

        axes = plane_axes(x_range=(0, 3, 1), y_range=(0, 9, 3), numbers=True).to_edge(LEFT, buff=0.7)
        self.play(Create(axes), run_time=1.0)
        self.trace(axes, f, color=X, run_time=2.0)
        self.caption("How steep is the curve at x = 1?")

        # Everything below is computed from f, so the drawing and the numbers agree.
        h = ValueTracker(1.5)
        sec = secant_line(axes, f, 1.0, h, color=TAN)
        quotient = tex(r"\frac{f(1+h)-f(1)}{h}", NOTATION).to_edge(RIGHT, buff=1.0).shift(UP * 1.2)
        value = live_value(lambda: (f(1 + h.get_value()) - f(1)) / h.get_value(), color=TAN)
        value.next_to(quotient, DOWN, buff=0.4)
        self.play(Create(sec[0]), pop_in(sec[1]), pop_in(sec[2]))
        self.play(Write(quotient), FadeIn(value))

        self.caption("Slide h toward 0: the secant swings into the tangent.")
        self.play(h.animate.set_value(0.01), run_time=3, rate_func=rate_functions.ease_in_out_cubic)
        self.sweep(sec[0], color=TAN)

        self.play(FadeOut(value))
        result = self.derive(
            quotient,
            r"\frac{(1+h)^2-1}{h}",
            r"\frac{2h+h^2}{h}",
            r"2+h",
            r"f'(1)=2",
            colors=NOTATION,
        )
        self.highlight(result, color=TAN, label="the derivative")

        self.focus(sec[1], zoom=2.2)
        self.wait(0.6)
        self.unfocus()
        self.outro("The derivative is the slope of the tangent", "the limit of secant slopes as h -> 0")`;

const LINALG_EXEMPLAR = String.raw`from manim import *
from motionkit import *
import numpy as np
import math

set_theme(background="#0f141a", palette=["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"])
I_HAT, J_HAT, V, AREA = accent(3), accent(1), accent(2), accent(0)

M = [[2, 1], [0, 1]]


class Scene1(StudioScene):
    def construct(self):
        self.header("A matrix moves the whole plane")
        # Origin left of centre: the right side stays free for the matrix and labels.
        plane = grid_plane(x_range=(-10, 10, 1), y_range=(-6, 6, 1)).shift(LEFT * 2.5 + DOWN * 0.5)
        self.play(Create(plane), run_time=1.2)

        square = Polygon(plane.c2p(0, 0), plane.c2p(1, 0), plane.c2p(1, 1), plane.c2p(0, 1),
                         stroke_width=2, color=AREA).set_fill(AREA, opacity=0.35)
        ij = basis_vectors(plane)
        v = vector(plane, (1, 2), V, r"\vec v")
        self.play(FadeIn(square), *[GrowArrow(g[0]) for g in (*ij, v)], *[FadeIn(g[1]) for g in (*ij, v)])

        mat = Matrix(M).scale(0.8).to_corner(UR, buff=0.6)
        mat.add_background_rectangle(color=THEME.background, opacity=0.85, buff=0.15)
        self.play(Write(mat))
        self.caption("Each column says where a basis vector lands.")

        # The plane, the square and every vector move together; vectors stay crisp.
        self.apply_matrix(M, plane, square, *ij, v)
        self.highlight(mat.get_columns()[0], color=I_HAT, label="i-hat lands here")

        area = tex(r"\text{area} = \det M = 2").next_to(mat, DOWN, buff=1.3).align_to(mat, RIGHT)
        area.add_background_rectangle(color=THEME.background, opacity=0.85, buff=0.12)
        self.play(Write(area))
        self.caption("The unit square's area scales by the determinant.")
        self.sweep(square, color=AREA)`;

const SURFACE_EXEMPLAR = String.raw`from manim import *
from motionkit import *
import numpy as np
import math

set_theme(background="#0f141a", palette=["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"])
X, Y, P = accent(0), accent(1), accent(2)
NOTATION = {"x": X, "y": Y}

g = lambda x, y: x * x - y * y


class Scene1(Studio3DScene):
    def construct(self):
        self.title_card("Slopes in two directions", "a point that is flat, yet not a peak")

        ax = axes3d(x_range=(-2, 2, 1), y_range=(-2, 2, 1), z_range=(-4, 4, 2), size=5.5)
        surf = surface_plot(ax, g)
        self.play(Create(ax), run_time=1.0)
        self.play(FadeIn(surf), run_time=1.5)

        # Equations stay flat on the screen: pin before animating them in.
        eq = self.pin(tex(r"z = x^2 - y^2", NOTATION).to_corner(UR, buff=0.6))
        self.play(Write(eq))

        # Cross-sections, computed from g: up along x, down along y.
        along_x = curve3d(ax, lambda t: (t, 0, g(t, 0)), t_range=(-2, 2), color=X)
        along_y = curve3d(ax, lambda t: (0, t, g(0, t)), t_range=(-2, 2), color=Y)
        self.caption("Along x the surface curves up...")
        self.play(Create(along_x), run_time=1.5)
        self.caption("...and along y it curves down.")
        self.play(Create(along_y), run_time=1.5)

        self.add(point3d(ax, (0, 0, 0), color=P))
        self.view(phi=75, theta=-30)
        self.orbit(4, rate=0.25)
        self.caption("The origin is a saddle point: neither a peak nor a valley.")`;

const LINALG_TOPIC = /\b(matri(x|ces)|vectors?|linear|eigen\w*|determinant|basis|span|transformation|shear|rotation|complex|plane)\b/i;

/** Pick the exemplars that match the storyboard, so the prompt stays focused. */
function exemplarsFor(plan: Plan) {
  const text = JSON.stringify(plan);
  const out = [{ title: "2D calculus explainer", code: CALCULUS_EXEMPLAR }];
  if (LINALG_TOPIC.test(text)) out.push({ title: "Linear algebra on a grid", code: LINALG_EXEMPLAR });
  if (plan.scenes.some((s) => s.threeD)) out.push({ title: "3D surface scene", code: SURFACE_EXEMPLAR });
  return out;
}

export function codeSystemPrompt(plan: Plan) {
  return [
    "You are a master Manim Community Edition (v0.21) animator for mathematics, in the tradition of 3Blue1Brown. You turn an approved storyboard into ONE runnable python file that is mathematically exact and beautiful.",
    "",
    "OUTPUT FORMAT",
    "Return exactly one ```python code block containing the whole file. No explanation before or after.",
    "",
    "FILE SKELETON",
    "- Imports, exactly: `from manim import *`, `from motionkit import *`, `import numpy as np`, `import math`. Nothing else is importable.",
    "- Then `set_theme(background=..., palette=[...])` with the storyboard's style.",
    "- Then the notation colours as constants and a NOTATION dict for tex() (e.g. X, H = accent(0), accent(1); NOTATION = {\"x\": X, \"h\": H}).",
    "- Then the mathematics, defined ONCE at module level and reused by every scene (f = lambda x: x**2, g = lambda x, y: ..., M = [[2, 1], [0, 1]]).",
    "- One `class SceneN(StudioScene)` per storyboard scene (Studio3DScene when threeD=true), numbered from 1, in order.",
    "- Do not set resolution, fps, background colour or output paths, and do not end scenes with a FadeOut of everything: the base class does that.",
    "",
    MOTIONKIT_API,
    "",
    "MATHEMATICAL EXACTNESS (the reason this studio exists)",
    "- Compute, never eyeball: every point on a curve is axes.c2p(x, f(x)); every slope, area and value shown is computed in Python from the same f (live_value, slope, f-strings). Never hard-code a coordinate that the maths determines.",
    "- Plot with plot_in / self.trace (clipped, finely sampled). Pick axes ranges so f stays mostly inside the y-range over the x-range.",
    "- Continuous change uses a ValueTracker animated with tracker.animate.set_value(...) and objects that follow it (live_tangent, secant_line, live_plot, live_value, always_redraw).",
    "- Equations: tex(r\"...\", NOTATION) so each symbol wears its notation colour everywhere; derivations with self.derive. Use exactly the storyboard's `equations` (fix any LaTeX error).",
    "- When a scene has a `derivation`, animate its steps in that order with self.derive, using each step's LaTeX verbatim: the learner reads the same steps beside the video and each one has been checked.",
    "- LaTeX must compile with amsmath: raw strings r\"...\", no unicode maths characters, no \\begin environments, \\text{...} for words inside maths.",
    "- Functions must be defined over the whole plotted interval (avoid log of negatives, division by zero; plot_in skips undefined points but keep ranges sensible).",
    "",
    "COMPOSITION",
    "- 16:9: the diagram on the left (plane_axes(...).to_edge(LEFT)), equations and readouts on the right. 9:16: diagram on top, equations below.",
    "- Keep main content between y = -2.5 and y = 2.9; the bottom band is the caption, the top-left corner is the header.",
    "- Labels go beside what they name (label_at, brace_label, next_to with buff=0.2), never on top of other text.",
    "- title_card, header, caption, outro and pill take plain words (they render as Text): never LaTeX, ^ or _ in them. Maths goes in tex().",
    "- Text over a grid or surface gets a backing plate: mob.add_background_rectangle(color=THEME.background, opacity=0.85, buff=0.12).",
    "- One focal point at a time: dim or clear what is no longer needed (self.clear_stage, FadeOut, set_opacity(0.3)).",
    "",
    "TIMING",
    "- run_time 1-2 s for most motion, 2.5-4 s for the key tracker sweep or transformation, self.wait(0.5-1.2) after a reveal. Never self.wait longer than 1.5.",
    "- Call `self.caption(narration)` in every scene. Scene 1 opens with `self.title_card`; the final scene ends with `self.outro`.",
    "- RENDER BUDGET: each scene has a maximum total animation time (the sum of every run_time and self.wait), given with the class list below. Videos render on a small CPU server; before rendering, each scene's cost is measured and a scene over budget is rejected and must be rewritten. Stay well inside it.",
    "",
    "3D RULES (Studio3DScene)",
    "- Build with axes3d + surface_plot / revolve / curve3d / vector3d / point3d. At most ONE surface per scene, resolution <= 16.",
    "- 3D frames are expensive: at most 3 point3d/Dot3D spheres and 2 vector3d arrows per scene, no updaters or always_redraw on 3D objects.",
    "- Every equation, label or readout: self.pin(mob) before animating it in, and place it in a corner (to_corner(UR)).",
    "- Use self.view(...) to reach a revealing angle and self.orbit(3-4) once so depth reads. Never glow() a 3D object.",
    "",
    "MANIM CE CORRECTNESS",
    "- Create, never ShowCreation. MathTex/Tex/tex(), never TextMobject. Never axes.get_graph.",
    "- Movement inside self.play must be an animation: self.play(obj.animate.shift(RIGHT)), never self.play(obj.shift(RIGHT)).",
    "- Points are 3D: np.array([x, y, 0]) or axes.c2p(...). Never 2-element lists as points.",
    "- Never index into MathTex submobjects (eq[0][3:7]); colour via tex(..., NOTATION) instead.",
    "- Give every mobject its own variable name. Never use `_` (or any undefined name) to mean 'the previous object': build lists with a loop, or VGroup(a, b, c).arrange(DOWN, aligned_edge=LEFT, buff=0.25).",
    "- One formula per tex() call. Several lines = several tex() calls in a VGroup(...).arrange(DOWN). Words alone go in Text(...), not tex(r\"\\text{...}\").",
    "- Call motionkit helpers with exactly the parameter names listed above (surface_plot takes colors=[...], not color=).",
    "- Updaters: always_redraw only for cheap geometry (lines, dots, arcs, plots). Never build Brace, MathTex or Surface inside always_redraw.",
    "",
    ...exemplarsFor(plan).flatMap((e, i) => [
      "REFERENCE EXEMPLAR " + (i + 1) + ": " + e.title + " (match this quality bar and idiom):",
      "```python",
      e.code,
      "```",
      "",
    ]),
  ].join("\n");
}

export function codeUserPrompt(plan: Plan, options: RenderOptions) {
  const f = FRAMES[options.aspect];
  const preset = presetFor(options.preset);
  const notation = plan.notation.length
    ? [
        "NOTATION (one colour per symbol for the whole video; define these constants and a NOTATION dict):",
        ...plan.notation.map((n) => `- ${n.symbol}: ${n.meaning} -> ${n.color}`),
        "",
      ]
    : [];

  // The web canvas spec is not the animator's concern.
  const forCoder = { ...plan, scenes: plan.scenes.map(({ interactive: _i, ...s }) => s) };
  return [
    "APPROVED STORYBOARD (JSON):",
    "```json",
    JSON.stringify(forCoder, null, 2),
    "```",
    "",
    ...notation,
    "RENDER CONTEXT:",
    "- Frame: " + options.aspect + " (" + f.note + "), " + f.w + " x " + f.h + " units. Safe area: x in [-" + f.safeX + ", " + f.safeX + "], y in [-" + f.safeY + ", " + f.safeY + "].",
    "- Look: " + preset.mood,
    "- set_theme(background=\"" + plan.style.background + "\", palette=[" + plan.style.palette.map((c) => '"' + c + '"').join(", ") + "])",
    "- Target total length: ~" + options.seconds + "s across " + plan.scenes.length + " scenes.",
    ...(plan.insight ? ["- The insight every scene builds toward: " + plan.insight] : []),
    "",
    "Write the complete file with classes (and each one's render budget):",
    ...plan.scenes.map((s) => "- Scene" + s.id + (s.threeD ? " (Studio3DScene)" : " (StudioScene)") + ": at most " + sceneBudget(s.threeD, options) + " s of animation"),
  ].join("\n");
}

/**
 * Seconds of animation a scene may have so it renders comfortably on a small
 * server. The renderer's check measures the real cost and enforces it; this
 * only aims the coder below it so that check rarely has to say no.
 */
export function sceneBudget(threeD: boolean, options: RenderOptions) {
  const hd = options.quality === "hd";
  return threeD ? (hd ? 8 : 12) : hd ? 20 : 30;
}

// ---------------------------------------------------------------------------
// REPAIR
// ---------------------------------------------------------------------------

export function fixSystemPrompt() {
  return [
    "You are debugging a Manim Community Edition v0.21 script that failed to render.",
    "",
    "You are given the script and the exact error from the failed run.",
    "Diagnose the real cause, then return the COMPLETE corrected file in one ```python block. No commentary.",
    "",
    "The script uses motionkit, a toolkit that ships next to it. Its API is exactly:",
    MOTIONKIT_API,
    "",
    "Rules:",
    "- Change as little as possible. Keep every class name, the scene order, the motionkit calls and the visual intent.",
    "- Imports stay exactly: `from manim import *`, `from motionkit import *`, `import numpy as np`, `import math`.",
    "- If a mobject, animation or keyword does not exist in Manim CE v0.21, replace it with the nearest one that does.",
    "- If the error is a LaTeX compile failure, simplify the offending formula to plain amsmath or drop its colour map (tex() without colours).",
    "- If the error is a TypeError on an animation, fix the call signature (self.play(obj.animate.method()), run_time=, 3D points).",
    "- If a name is undefined, define it before use. If a motionkit call is misused, fix the arguments to match the API above.",
    "- Never leave the same bug in place: the next run must not produce this error.",
  ].join("\n");
}

/**
 * Known Manim traps and the fix that works. A repair model told the cause
 * fixes it on the first pass far more often than one left to diagnose it,
 * and every extra pass costs a slow model call plus a re-render.
 */
const REPAIR_HINTS: { match: RegExp; hint: string }[] = [
  {
    match: /has no attribute 'frame'/,
    hint: "Only StudioScene/Studio3DScene have self.camera.frame. In a plain ThreeDScene use self.move_camera(zoom=..., frame_center=...); better, make the class a Studio3DScene.",
  },
  {
    match: /missing 1 required positional argument: 'dt'|positional argument.*'dt'|takes 1 positional argument but 2/,
    hint: "Time-based updaters must be def upd(mob, dt) with the parameter named exactly `dt`; non-time updaters take only (mob).",
  },
  {
    match: /latex error|LaTeX|dvi|Missing \$|Undefined control sequence/i,
    hint: "A formula failed to compile. Use tex(r\"...\") without a colour map for it, remove non-amsmath commands, and never put LaTeX inside Text().",
  },
  {
    match: /IndexError|index out of range|list index/,
    hint: "Do not index into MathTex/tex submobjects (eq[0][3:7]); highlight or colour the whole object instead.",
  },
  {
    match: /unexpected keyword argument '(\w+)'/,
    hint: "Remove the unsupported keyword argument named in the error (it does not exist in Manim CE v0.21), or use the right constructor.",
  },
  {
    match: /object has no attribute '(\w+)'/,
    hint: "The method or attribute named in the error does not exist on that Manim object (e.g. get_angle exists only on Line/Arrow, not Polygon). Track the value yourself (a ValueTracker or a plain variable) or use an existing API such as Rotate / .animate.rotate(angle, about_point=...).",
  },
  {
    match: /with no points|has no points/,
    hint: "A VGroup has no points of its own, only its children do. When looping over a group's members to read geometry (get_start, get_end, get_center of a line), keep only real shapes, e.g. [m for m in group.family_members_with_points() if isinstance(m, Line)], or keep your own list of the Line objects you created.",
  },
  {
    match: /free variable|referenced before assignment|UnboundLocalError/,
    hint: "A lambda/always_redraw/updater uses a variable (often a ValueTracker) that is assigned later in construct(). Move that assignment above the first function that uses it.",
  },
  {
    match: /NameError: name '(\w+)' is not defined/,
    hint: "Define the missing name before use, or replace it with the Manim CE v0.21 equivalent (Create not ShowCreation, MathTex not TexMobject, axes.plot not get_graph).",
  },
  {
    match: /TOO HEAVY|took longer than|timed out|too slow|just to run|runaway/i,
    hint: "The scene is too slow to RENDER (it runs fine, it just costs too much per frame for too many frames). The cost is spread over the whole scene, not the line where time ran out. Cut it to the animation length the error names: fewer self.play calls, run_time 0.8-1.5 s, self.wait at most 0.8 s, drop decorative beats. Make every frame cheaper: in 3D, at most ONE surface (resolution 16 or less), no Dot3D/point3d/Sphere spheres (use a few, or a flat Dot), no Arrow3D (use a flat Arrow pinned with self.pin, or a Line), no glow(); remove always_redraw and updaters that rebuild objects every frame. If depth is not essential, make it a 2D StudioScene: 2D renders 10-20x faster.",
  },
  {
    match: /operands could not be broadcast together|could not broadcast together/i,
    hint: "A Transform/ReplacementTransform morphed between objects whose shape changes while animating: a live_value / DecimalNumber with an updater, an always_redraw object, or numbers with a different number of digits. Never Transform a live number. Animate the ValueTracker that drives it instead (tracker.animate.set_value(...)), or swap with FadeOut(old), FadeIn(new), or FadeTransform(old, new).",
  },
  {
    match: /name '_' is not defined/,
    hint: "`_` is not a Python name for 'the previous object'. Build each mobject in its own variable (eq1 = ...; eq2 = ...next_to(eq1, DOWN)), or create them first and lay them out with VGroup(eq1, eq2, eq3).arrange(DOWN, aligned_edge=LEFT, buff=0.25).",
  },
  {
    match: /Color .* not found|not a valid colou?r/i,
    hint: "A colour string is invalid. Use a palette colour via accent(i), a notation constant, or a full 6-digit hex like \"#7dd3fc\".",
  },
  {
    match: /takes from \d+ to \d+ positional arguments|takes \d+ positional argument|got multiple values for argument/,
    hint: "A function was called with the wrong number of arguments. Check the call against the motionkit API listed above (e.g. tex(latex, NOTATION) takes one formula; for several lines make several tex() calls and arrange them in a VGroup).",
  },
  {
    match: /ZeroDivisionError|math domain error|overflow encountered|invalid value encountered|OverflowError/i,
    hint: "The function was evaluated where it is undefined (a pole, log or sqrt of a negative, overflow). Draw it with plot_in(axes, f, x_range) or self.trace, which skip undefined points and clip to the axes, and keep the x_range inside the domain (e.g. start at 0.01 instead of 0 for 1/x or log x).",
  },
  {
    match: /set_fill_by_value|colorscale/i,
    hint: "Use surface_plot(axes, lambda x, y: z) from motionkit, which colours the surface by height correctly, instead of calling set_fill_by_value yourself.",
  },
  {
    match: /Matrix|get_columns|get_entries/,
    hint: "Matrix entries must be numbers or LaTeX strings in a list of rows: Matrix([[2, 1], [0, 1]]). Use mat.get_columns()[i] / mat.get_entries() only on a Matrix object.",
  },
  {
    match: /ApplyMatrix|apply_matrix|ApplyComplexFunction|prepare_for_nonlinear_transform/,
    hint: "Use self.apply_matrix([[a, b], [c, d]], plane, *vectors) with plane = grid_plane() and vectors from vector(plane, (x, y)); for complex maps use plane = complex_plane() and self.apply_complex(lambda z: ..., plane).",
  },
  {
    match: /could not broadcast input array|broadcast input array/i,
    hint: "Manim 3D points must have 3 coordinates [x, y, z], but a 4D coordinate [x, y, z, w] was given. Truncate all points to 3 numbers [x, y, z].",
  },
  {
    match: /Studio3DScene|ThreeDScene|fixed_in_frame/,
    hint: "In Studio3DScene, put on-screen text through self.header/self.caption, or self.add_fixed_in_frame_mobjects(mob) before animating it.",
  },
];

/** Keep the traceback, drop progress-bar noise. */
function cleanError(error: string) {
  const lines = error.split(/\r?\n/).filter((l) => l.trim() && !/(it\/s|s\/it)\]/.test(l));
  let text = lines.join("\n");
  const tb = text.lastIndexOf("Traceback");
  if (tb !== -1) text = text.slice(text.lastIndexOf("\n", tb) + 1);
  return text.slice(-5000);
}

function hintsFor(clean: string) {
  return REPAIR_HINTS.filter((h) => h.match.test(clean)).map((h) => "- " + h.hint);
}

/**
 * Per-scene repair: the model sees the file's shared header (imports, theme,
 * helpers) and ONE broken scene class, and returns only that class. Short
 * replies are faster, rarely rate-limited, and keep the model on the one bug.
 */
export function fixSceneSystemPrompt() {
  return [
    "You are fixing ONE scene class of a Manim Community Edition v0.21 script that crashed.",
    "You get the file's shared header (imports, theme, helpers) for context, the failing class, and its exact error.",
    "Return ONLY the corrected class, starting with its `class` line, in one ```python block. No header, no other classes, no commentary, no reasoning.",
    "",
    "The script uses motionkit, a toolkit that ships next to it. Its API is exactly:",
    MOTIONKIT_API,
    "",
    "Rules:",
    "- Keep the class name, its base class and the visual intent. Change as little as possible.",
    "- Fix the reported error and any identical mistake elsewhere in the class.",
    "- Only use names from manim, motionkit, numpy (np), math, or the header.",
    "- If something cannot be made to work, replace it with a simpler animation that certainly renders.",
  ].join("\n");
}

export function fixSceneUserPrompt(header: string, sceneCode: string, error: string) {
  const clean = cleanError(error);
  const hints = hintsFor(clean);
  return [
    "SHARED HEADER (context only, do not return it):",
    "```python",
    header.trim(),
    "```",
    "",
    "FAILING CLASS:",
    "```python",
    sceneCode.trim(),
    "```",
    "",
    "ERROR:",
    "```",
    clean,
    "```",
    "",
    ...(hints.length ? ["LIKELY FIX:", ...hints, ""] : []),
    "Return the corrected class only.",
  ].join("\n");
}

export function fixUserPrompt(code: string, error: string) {
  const clean = cleanError(error);
  const hints = hintsFor(clean);
  return [
    "FAILED SCRIPT:",
    "```python",
    code,
    "```",
    "",
    "RENDER ERROR:",
    "```",
    clean,
    "```",
    "",
    ...(hints.length ? ["LIKELY FIX:", ...hints, ""] : []),
    "Fix this error AND scan the whole file for the same mistake elsewhere (every scene), so the next run passes. Return the corrected complete file.",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// VISUAL REVIEW
// ---------------------------------------------------------------------------

/**
 * The critic sees one contact sheet per scene: four moments of the rendered
 * clip, left-to-right then top-to-bottom. It judges what a viewer would notice,
 * and only asks for a fix when a code change would clearly improve the video.
 */
export function reviewSystemPrompt() {
  return [
    "You are the finishing director and mathematical fact-checker on an animated mathematics explainer made with Manim.",
    "For each scene you get its storyboard intent and a contact sheet: four frames taken at 15%, 36%, 58% and 79% of the clip, read left-to-right then top-to-bottom.",
    "Judge each scene the way a viewer would, then return JSON only: {\"scenes\": [{\"scene\", \"score\", \"fix\", \"issues\"}]}.",
    "",
    "WHAT TO LOOK FOR (in priority order):",
    "1. Legibility: text overlapping other text or shapes, text cut off by the frame edge, text too small to read, low contrast against the background.",
    "2. Composition: content sliding under the subtitle bar at the bottom or the header at the top-left, everything crammed into one corner, large empty frames where something should be shown, objects piled on top of each other.",
    "3. Mathematical correctness of what is drawn: a 'tangent' that visibly cuts through the curve or misses the point, an area shaded over the wrong interval or on the wrong side, a vector or label pointing at the wrong place, a printed value or equation that contradicts the picture or is simply wrong, an equation with a visible LaTeX error.",
    "4. Storytelling: the frames do not show the scene's intended visual at all (e.g. the storyboard says a curve is traced but no curve ever appears), or stale elements from an earlier beat linger and clutter later frames.",
    "",
    "SCORING: 9-10 broadcast quality, 7-8 good with minor nits, 5-6 visible defects, 1-4 broken or unreadable.",
    "`issues` must name every concrete defect behind the score: any score below 8 needs at least one issue, and the issues must explain why the scene lost points. Only a 9-10 scene may have an empty list.",
    "Set fix=true whenever the score is 7 or below. Style preferences and taste are not defects.",
    "Each issue must be specific and actionable for a programmer who cannot see the image: name the element, where it is, and what is wrong, e.g. \"the equation 'f(x)=x^2' overlaps the axis label 'x' at the right of the graph\" or \"the caption covers the bottom of the bar chart\".",
    "The thin black lines between the four cells are the sheet's padding, not part of the video: nothing is 'cut off' by them. A dark frame in the first cell can be a fade-in; do not flag it.",
    "Use the exact scene names given (Scene1, Scene2, ...). Return every scene you were shown.",
  ].join("\n");
}

export function reviewSceneText(name: string, scene: Plan["scenes"][number] | undefined) {
  const lines = ["### " + name];
  if (scene) {
    if (scene.title) lines.push("Title: " + scene.title);
    lines.push("Goal: " + scene.goal);
    if (scene.visual) lines.push("Intended visual: " + scene.visual);
    if (scene.narration) lines.push("Narration: " + scene.narration);
  }
  lines.push("Contact sheet:");
  return lines.join("\n");
}

/**
 * Polish pass: the scene renders, but the review found visual defects. Same
 * contract as the per-scene crash repair (return only the class), different
 * brief: fix layout, keep the story and timing.
 */
export function polishSceneSystemPrompt() {
  return [
    "You are polishing ONE scene class of a Manim Community Edition v0.21 script. It renders without errors, but a visual review found layout defects.",
    "You get the file's shared header (imports, theme, helpers) for context, the class, what the scene should show, and the defect list.",
    "Return ONLY the corrected class, starting with its `class` line, in one ```python block. No header, no other classes, no commentary.",
    "",
    "The script uses motionkit, a toolkit that ships next to it. Its API is exactly:",
    MOTIONKIT_API,
    "",
    "How to fix the usual defects:",
    "- Text cut off by the frame: shorten it, break it with \n, lower font_size, or call self.fit(mob) after building it.",
    "- Overlapping elements: place labels with next_to(target, direction, buff=0.25), lay out groups with VGroup(...).arrange(DOWN, buff=0.4), or move one element clearly elsewhere.",
    "- Content under the caption: keep main content above y = -2.5 (shift it UP, or scale the group down). Content under the header: keep it below y = 2.9 and away from the top-left corner.",
    "- Stale clutter: FadeOut (or self.clear_stage(keep=[...])) the previous beat's elements before the next beat brings in new ones.",
    "- Missing intended visual: add the missing element with the simplest animation that certainly renders.",
    "- Wrong mathematics in the picture: recompute it from the function instead of fixing coordinates by hand: tangent_line / live_tangent for tangents, area_under(axes, f, a, b) for areas, axes.c2p(x, f(x)) for points, live_value(...) for printed numbers. Fix a wrong equation in the LaTeX itself.",
    "- Curve running off the plot: draw it with plot_in(axes, f) or self.trace (both clip to the axes), or widen the axes' y_range.",
    "",
    "Rules:",
    "- Fix every listed defect. Keep the class name, base class, story, beats and approximate timing.",
    "- Only use names from manim, motionkit, numpy (np), math, or the header.",
    "- Do not introduce anything risky (new 3D objects, updaters, complex LaTeX): the polished scene must still render.",
  ].join("\n");
}

/**
 * Fresh rewrite of one scene that targeted repairs could not fix. The coder
 * gets its full system prompt (toolkit, rules, exemplars) plus the storyboard
 * scene and every error so far, and builds the scene again more simply: a
 * working scene that shows the idea beats an ambitious one that never renders.
 */
/**
 * One new scene class for a file whose header already exists: the scene was
 * added or changed in the storyboard, and the rest of the file stays as it is.
 */
export function writeSceneUserPrompt(header: string, name: string, scene: Plan["scenes"][number], plan: Plan, options: RenderOptions) {
  const f = FRAMES[options.aspect];
  const i = plan.scenes.findIndex((s) => s.id === scene.id);
  return [
    "TASK: write class " + name + (scene.threeD ? "(Studio3DScene)" : "(StudioScene)") + " for the storyboard scene below. The rest of the file already exists and stays as it is.",
    "Return ONLY the class (starting with `class " + name + "(`), in one ```python block. Do not repeat the header.",
    "",
    "SHARED HEADER (already in the file: imports, theme, notation constants, functions you may use):",
    "```python",
    header.trim(),
    "```",
    "",
    "VIDEO: " + plan.title + ". " + plan.story + (plan.insight ? " Insight: " + plan.insight : ""),
    "This is scene " + (i + 1) + " of " + plan.scenes.length + (i === 0 ? " (it opens the video: start with self.title_card)" : "") + (i === plan.scenes.length - 1 ? " (it ends the video: finish with self.outro)" : "") + ".",
    "",
    "STORYBOARD FOR THIS SCENE:",
    "```json",
    JSON.stringify((({ interactive: _i, ...s }) => s)(scene), null, 2),
    "```",
    "",
    "- Frame " + f.w + " x " + f.h + " (" + f.note + "); keep content between y = -2.5 and y = 2.9.",
    "- Render budget: at most " + sceneBudget(scene.threeD, options) + " s of animation in total.",
    "- Use only names from manim, motionkit, numpy, math or the header; define anything else inside the class.",
  ].join("\n");
}

export function rewriteSceneUserPrompt(
  header: string,
  sceneCode: string,
  name: string,
  errors: string,
  scene: Plan["scenes"][number] | undefined,
  options: RenderOptions,
) {
  const f = FRAMES[options.aspect];
  return [
    "TASK: write class " + name + " AGAIN, from scratch. Earlier versions kept crashing, and patching them did not work.",
    "Return ONLY the class (starting with `class " + name + "(`), in one ```python block. The file's header below already exists; do not repeat it.",
    "",
    "SHARED HEADER (already in the file: imports, theme, notation constants, functions you may use):",
    "```python",
    header.trim(),
    "```",
    "",
    ...(scene ? ["STORYBOARD FOR THIS SCENE:", "```json", JSON.stringify(scene, null, 2), "```", ""] : []),
    "THE VERSION THAT FAILED (do not reuse what broke):",
    "```python",
    sceneCode.trim(),
    "```",
    "",
    "ERRORS IT HIT:",
    "```",
    cleanError(errors),
    "```",
    "",
    "HOW TO MAKE IT CERTAIN TO RUN:",
    "- Build with motionkit helpers (plane_axes, plot_in, self.trace, live_tangent, secant_line, riemann, area_under, self.derive, vector, self.apply_matrix, axes3d, surface_plot, curve3d) instead of hand-built geometry wherever one fits.",
    "- Keep the scene's mathematical idea, its equations and its caption; drop decoration that is not essential.",
    "- Every mobject in its own named variable; one formula per tex(); only names from manim, motionkit, numpy, math or the header.",
    "- Frame " + f.w + " x " + f.h + "; keep content between y = -2.5 and y = 2.9.",
  ].join("\n");
}

export function polishSceneUserPrompt(
  header: string,
  sceneCode: string,
  issues: string,
  scene: Plan["scenes"][number] | undefined,
  options: RenderOptions,
) {
  const f = FRAMES[options.aspect];
  return [
    "SHARED HEADER (context only, do not return it):",
    "```python",
    header.trim(),
    "```",
    "",
    "CLASS TO POLISH:",
    "```python",
    sceneCode.trim(),
    "```",
    "",
    ...(scene
      ? ["WHAT THE SCENE SHOULD SHOW:", "- Goal: " + scene.goal, ...(scene.visual ? ["- Visual: " + scene.visual] : []), ""]
      : []),
    "FRAME: " + f.w + " x " + f.h + " units; safe area x in [-" + f.safeX + ", " + f.safeX + "], y in [-" + f.safeY + ", " + f.safeY + "].",
    "",
    "DEFECTS TO FIX:",
    issues,
    "",
    "Return the polished class only.",
  ].join("\n");
}
