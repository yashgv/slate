/**
 * Pictures: what is drawn, what is refused, and that the numbers this side
 * reports are the ones the renderer computes for itself.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sceneSpecHash } from "@/lib/compose";
import { checkPlan } from "@/lib/math/checks";
import { carries, dropRepeats, lacksPicture, missesPicture, offTopic, onlyPictures, plainlyAsksFor, readLinear, strengthen, validatePicture, strays, wantedKinds, withLead } from "@/lib/pictures";
import { planWithoutModel } from "@/lib/planner";
import { anyPicturePrompt, picturePrompt, planSystemPrompt, planUserPrompt } from "@/lib/prompts";
import { coercePicture, DIAGRAM_NAMES, parsePlan, PICTURE_KINDS, PROP_NAMES, RenderOptions, titleFrom, type Picture } from "@/lib/schema";
import { compileScene, plain, templateFor, uprightWords } from "@/lib/templates";

const options = RenderOptions.parse({ preset: "slate", level: "school", space: "auto", approach: "intuition" });
const python = ["python", "python3"].find((p) => spawnSync(p, ["-c", "import manim"], { timeout: 60_000 }).status === 0);
const pic = (p: object) => coercePicture(p)!;
const movers = [{ name: "Bus", prop: "bus", start: 0, speed: 40 }, { name: "Car", prop: "car", start: 0, speed: 80, delay: 1 }];

const GOOD: [string, Picture, object][] = [
  ["balance", pic({ kind: "balance", equation: "3x + 4 = x + 10" }), { a: 3, b: 4, c: 1, d: 10 }],
  ["balance, unknown on the right", pic({ kind: "balance", equation: "20 + n = 6n + 5" }), { a: 1, b: 20, c: 6, d: 5 }],
  ["journey", pic({ kind: "journey", movers, numbers: [3] }), { movers: movers.map((m) => ({ delay: 0, ...m })), duration: 3 }],
  ["journey, passing one still parked", pic({ kind: "journey", movers: [{ name: "A", prop: "car", start: 0, speed: 50 }, { name: "B", prop: "car", start: 100, speed: 10, delay: 3 }], numbers: [4] }),
    { movers: [{ start: 0, speed: 50, delay: 0 }, { start: 100, speed: 10, delay: 3 }], duration: 4 }],
  ["journey, towards each other", pic({ kind: "journey", movers: [{ name: "A", prop: "train", start: 0, speed: 90 }, { name: "B", prop: "train", start: 300, speed: -60 }], numbers: [3] }),
    { movers: [{ start: 0, speed: 90, delay: 0 }, { start: 300, speed: -60, delay: 0 }], duration: 3 }],
  ["throw", pic({ kind: "throw", numbers: [5, 20, 10] }), { height: 5, speed: 20, gravity: 10 }],
  ["fill", pic({ kind: "fill", numbers: [60, 12, 8, 2] }), { capacity: 60, start: 12, rate_in: 8, rate_out: 2 }],
  ["empty", pic({ kind: "fill", numbers: [60, 45, 1, 10] }), { capacity: 60, start: 45, rate_in: 1, rate_out: 10 }],
  ["blocks", pic({ kind: "blocks", numbers: [4, 3, 2] }), { l: 4, w: 3, h: 2 }],
  ["tiles", pic({ kind: "tiles", equation: "(x+3)^2" }), { a: 3, b: 3 }],
  ["fraction", pic({ kind: "fraction", equation: "\\frac{3}{4} - \\frac{1}{6}" }), { n1: 3, d1: 4, n2: 1, d2: 6, op: "-" }],
];

const it1 = (label: string, value?: number, text = "", text2 = "") => ({ label, value, text, text2 });
/** Atlas pictures that work something out, with the arguments the renderer gets. */
const COUNTED: [string, Picture, object][] = [
  ["numberline", pic({ kind: "numberline", equation: "3 - 7" }), { start: 3, moves: [-7] }],
  ["numberline, two steps from below zero", pic({ kind: "numberline", equation: "−5 + 8 − 2" }), { start: -5, moves: [8, -2] }],
  ["mean", pic({ kind: "mean", numbers: [2, 7, 3, 8] }), { values: [2, 7, 3, 8] }],
  ["triangle", pic({ kind: "triangle", numbers: [70, 45] }), { a: 70, b: 45 }],
  ["bits", pic({ kind: "bits", numbers: [13] }), { value: 13 }],
  ["percent", pic({ kind: "percent", numbers: [80, 30] }), { amount: 80, part: 30 }],
  ["percent, not a whole number of tenths", pic({ kind: "percent", numbers: [60, 17] }), { amount: 60, part: 17 }],
  ["place value", pic({ kind: "place", numbers: [205] }), { value: 205 }],
  ["search", pic({ kind: "search", numbers: [16, 14] }), { count: 16, place: 14 }],
  ["search, first place", pic({ kind: "search", numbers: [9, 1] }), { count: 9, place: 1 }],
  ["forces", pic({ kind: "forces", item: "car", items: [it1("Engine", 900, "", "right"), it1("Drag", 400, "", "left")] }), { items: [{ text: "right", value: 900 }, { text: "left", value: 400 }] }],
  ["cipher", pic({ kind: "cipher", equation: "Hello", numbers: [3] }), { message: "HELLO", shift: 3 }],
];
/** Atlas pictures with nothing to work out. */
const TOLD: Picture[] = [
  pic({ kind: "timeline", items: [it1("Moon landing", 1969, "", "July 1969"), it1("Sputnik", 1957), it1("Gagarin", 1961)] }),
  pic({ kind: "chart", unit: "billion", items: [it1("1800", 1), it1("1900", 1.6), it1("2000", 6.1)] }),
  pic({ kind: "layers", layout: "ring", items: [it1("Skin", 1), it1("Flesh", 30), it1("Stone", 9)] }),
  pic({ kind: "compare", nodes: [{ id: "a", label: "Town", prop: "house" }, { id: "b", label: "Farm", prop: "tree" }], items: [it1("Noise", undefined, "Loud", "Quiet"), { ...it1("People", 500), value2: 5 }] }),
  pic({ kind: "spectrum", numbers: [0, 14], items: [it1("Lemon", 2), it1("Water", 7)] }),
  pic({ kind: "pyramid", items: [it1("King"), it1("Lords"), it1("Peasants")] }),
  pic({ kind: "causes", items: [it1("Debt"), it1("Hunger"), it1("Bastille"), it1("Revolution")] }),
  pic({ kind: "loop", numbers: [5], item: "star" }), pic({ kind: "circuit", layout: "both" }), pic({ kind: "wave", numbers: [1, 2, 2, 5] }),
  pic({ kind: "daynight" }), pic({ kind: "particles" }), pic({ kind: "diagram", subject: "volcano" }),
];
const call = (p: Picture) => (validatePicture(p) as any).call as string;

const flow = { kind: "flow", layout: "cycle", nodes: [{ id: "sea", label: "Sea", prop: "ocean" }, { id: "c", label: "Clouds", prop: "clouds" }],
  links: [{ from: "sea", to: "Clouds", label: "Water rises.", carry: "water" }, { from: "c", to: "nowhere", label: "?", carry: "" }] };

describe("validatePicture", () => {
  it("accepts a picture of every kind", () => {
    for (const [name, p] of GOOD) expect(validatePicture(p), name).toMatchObject({ ok: true, checked: true, module: "picturekit" });
    for (const [name, p] of COUNTED) expect(validatePicture(p), name).toMatchObject({ ok: true, checked: true, module: "atlas" });
    for (const p of TOLD) expect(validatePicture(p), p.kind).toMatchObject({ ok: true, module: p.kind === "diagram" ? "diagrams" : "atlas" });
    expect(new Set([...GOOD, ...COUNTED].map(([, p]) => p.kind).concat(TOLD.map((p) => p.kind), "flow"))).toEqual(new Set(PICTURE_KINDS));
  });

  it("states the answer it will draw", () => {
    const say = (p: object) => (validatePicture(pic(p)) as any).detail;
    expect(say({ kind: "balance", equation: "3x + 4 = x + 10" })).toBe("x = 3 balances: both sides come to 13.");
    expect(say({ kind: "journey", movers, numbers: [3] })).toBe("they meet after 2 h, 80 km along.");
    expect(say({ kind: "fraction", equation: "1/2 + 1/2" })).toBe("2/2 = 1.");
  });

  it("refuses what it could not draw honestly", () => {
    const why = (p: object) => (validatePicture(pic(p)) as any).reason;
    expect(why({ kind: "balance", equation: "2x + 1 = 6" })).toMatch(/2\.5/);
    expect(why({ kind: "balance", equation: "2x - 3 = 7" })).toMatch(/negative weight/);
    expect(why({ kind: "balance", equation: "x^2 = 9" })).toMatch(/linear/);
    expect(why({ kind: "balance", equation: "2x + 1 = 2x + 5" })).toMatch(/cancels/);
    expect(why({ kind: "fill", numbers: [60, 0, 5, 5] })).toMatch(/never changes/);
    expect(why({ kind: "blocks", numbers: [10, 3, 2] })).toMatch(/1 to 6/);
    expect(why({ kind: "fraction", equation: "1/7 + 1/9" })).toMatch(/too thin/);
    expect(why({ kind: "journey", movers: [{ name: "A", start: 10, speed: -20 }], numbers: [2] })).toMatch(/runs off/);
    expect(why({ kind: "flow", nodes: flow.nodes, links: [] })).toMatch(/connected/);
  });

  it("keeps the clock running until two movers meet", () => {
    const v = validatePicture(pic({ kind: "journey", movers, numbers: [1.5] })) as any;
    expect(v.facts).toEqual([2, 80]);
    expect(v.call).toContain("], 3, unit");
  });

  it("puts events in order, months included, and draws years as a line", () => {
    const t = call(TOLD[0]);
    expect(t.indexOf("Sputnik")).toBeLessThan(t.indexOf("Gagarin"));
    expect(t).toContain("value=1969.54");
    expect(call(TOLD[1])).toContain('layout="line"');
    expect(call(pic({ kind: "chart", items: [it1("Tea", 3), it1("Milk", 5)] }))).toContain('layout="bars"');
  });

  it("refuses an atlas picture that would mislead", () => {
    const why = (p: object) => (validatePicture(pic(p)) as any).reason;
    expect(why({ kind: "timeline", items: [it1("A", 1900), it1("B"), it1("C")] })).toMatch(/each with its year/);
    expect(why({ kind: "chart", items: [it1("A", -2), it1("B", 3)] })).toMatch(/negative/);
    expect(why({ kind: "spectrum", numbers: [0, 14], items: [it1("A", 2), it1("B", 15)] })).toMatch(/off its end/);
    expect(why({ kind: "forces", items: [it1("Push", 5), it1("Pull", 5, "", "left")] })).toMatch(/direction/);
    expect(why({ kind: "compare", nodes: [{ id: "a", label: "A" }], items: [] })).toMatch(/two things/);
    expect(why({ kind: "diagram", subject: "unicorn" })).toMatch(/no drawing/);
    expect(why({ kind: "triangle", numbers: [100, 70] })).toMatch(/30°/);
  });

  it("says that facts it was told are not checked", () => {
    for (const p of TOLD.slice(0, 7)) expect(validatePicture(p), p.kind).toMatchObject({ checked: false, detail: expect.stringMatching(/not checked/) });
  });

  it("does not claim a flow's words are checked", () => {
    expect(validatePicture(pic(flow))).toMatchObject({ ok: true, checked: false });
  });
});

describe("reading what models write", () => {
  it("reads equations however they are typed", () => {
    expect(readLinear("$3x + 4 = x + 10$")).toEqual({ a: 3, b: 4, c: 1, d: 10, name: "x" });
    expect(readLinear("10 = 2 \\cdot n + 4")).toEqual({ a: 0, b: 10, c: 2, d: 4, name: "n" });
    for (const bad of ["3x + 4", "x + y = 3", "2(x+1) = 6", "x = 1 = 2"]) expect(readLinear(bad), bad).toBeNull();
  });

  it("maps everyday words to the art and labels to ids", () => {
    const p = pic(flow);
    expect(p.nodes.map((n) => n.prop)).toEqual(["sea", "cloud"]);
    expect(p.links[0]).toMatchObject({ to: "c", carry: "drop" });
    expect(coercePicture({ kind: "hologram" })).toBeNull();
  });

  it("has a drawing for every name it offers", () => {
    const art = fs.readdirSync(path.join(__dirname, "../renderer/art")).map((f) => f.replace(".svg", "")).sort();
    expect(art).toEqual([...PROP_NAMES].sort());
  });

  it("keeps words upright and cuts long text at a word", () => {
    expect(uprightWords("Branch on x_2 = 1")).toBe("\\text{Branch on }x_2 = 1");
    expect(uprightWords("\\frac{a}{bc} + \\sin x")).toBe("\\frac{a}{bc} + \\sin x");
    expect(plain("word ".repeat(60))).toMatch(/word…$/);
  });
});

describe("in a storyboard", () => {
  const plan = parsePlan({ title: "Water", story: "s", insight: "Round and round", scenes: [{ id: 1, title: "The cycle", goal: "g", narration: 'A "quoted" line', picture: flow }] });

  it("compiles with no model, whatever else the scene holds", () => {
    const scene = { ...plan.scenes[0], threeD: true, frames: [{ t: 0, action: "Explode", targets: [], duration: 1 }] };
    expect(templateFor(scene).kind).toBe("picture");
    const code = compileScene(plan, scene, options)!.code;
    expect(code).toContain("picturekit.flow(self, [dict(id=\"sea\"");
    expect(code).toContain('intro="A \\"quoted\\" line"');
    expect(code).toContain("self.outro(");
  });

  it("drops a picture that cannot be drawn and says why", () => {
    const { plan: out, checks } = checkPlan({ ...plan, scenes: [{ ...plan.scenes[0], picture: pic({ kind: "balance", equation: "2x = 5" }) }] });
    expect(out.scenes[0].picture).toBeNull();
    expect(checks.find((c) => c.kind === "picture")).toMatchObject({ status: "warning" });
  });

  it("shows the same picture once, however many titles it was given", () => {
    const scene = (id: number, numbers: number[]) => ({ ...plan.scenes[0], id, title: "Take " + id, narration: "n" + id, picture: pic({ kind: "blocks", numbers }) });
    const out = dropRepeats({ ...plan, scenes: [scene(1, [2, 2, 2]), scene(2, [2, 2, 2]), scene(3, [2, 2, 3])] });
    expect(out.scenes.map((s) => [s.id, s.title])).toEqual([[1, "Take 1"], [2, "Take 3"]]);
  });

  it("does not make lessons saved before pictures look edited", () => {
    const { picture: _p, ...old } = { ...plan.scenes[0], picture: null };
    expect(sceneSpecHash({ ...old, picture: null } as any)).toBe(sceneSpecHash(old as any));
  });

  it("notices a storyboard about something else", () => {
    const calculus = parsePlan({ title: "Derivatives", story: "How steep is a curve?", scenes: [{ id: 1, title: "Secants", goal: "slope" }] });
    expect(offTopic("create a short doraemon story", calculus)).toBe(true);
    expect(offTopic("explain differentiation: the derivative", calculus)).toBe(false);
    expect(offTopic("How does the water cycle work?", plan)).toBe(false);
    expect(offTopic("3x + 4 = 10", calculus)).toBe(false);
  });
});

describe("choosing the picture", () => {
  const plan = (pictures: (object | null)[], extra: object = {}) =>
    parsePlan({ title: "T", story: "s", insight: "i", scenes: pictures.map((picture, i) => ({ id: i + 1, title: "Scene " + i, goal: "g", narration: "n" + i, picture, ...extra })) });
  const badge = (n: number) => ({ kind: "flow", nodes: [{ id: "a", label: "Idea " + n, prop: "token" }, { id: "b", label: "Notion", prop: "token" }], links: [{ from: "a", to: "b", label: "x", carry: "" }] });
  const kinds = (p: ReturnType<typeof plan>) => p.scenes.map((s) => s.picture?.kind ?? "-");

  it("knows a topic it has an exact picture for", () => {
    const kind = (q: string) => plainlyAsksFor(q)?.kind ?? null;
    expect(kind("why do we get day and night?")).toBe("daynight");
    expect(plainlyAsksFor("Label a plant cell")?.subject).toBe("plantcell");
    expect(plainlyAsksFor("add a half and a third")?.equation).toBe("1/2 + 1/3");
    expect(plainlyAsksFor("show 9 in binary")?.numbers).toEqual([9]);
    expect(plainlyAsksFor("solve 5x + 2 = 2x + 14 for year 8")?.equation).toContain("5x + 2 = 2x + 14");
    expect(plainlyAsksFor("find the mean of 4, 6 and 11")?.numbers).toEqual([4, 6, 11]);
    expect(kind("what does democracy mean")).toBeNull();
    expect(validatePicture(plainlyAsksFor("what happens when you open a website")!)).toMatchObject({ ok: true });
    for (const q of ["the life of a river dolphin", "how to loop a scarf", "who invented the triangle sandwich", "why was the battle of Hastings important", "the heart of the city"]) expect(kind(q), q).toBeNull();
    for (const q of ["1/2 of the class", "x = 4", "binary stars"]) expect(() => plainlyAsksFor(q)).not.toThrow();
  });

  it("puts that picture first and keeps the model's better numbers", () => {
    expect(kinds(strengthen("how do volcanoes erupt", plan([badge(1), badge(2)])))).toEqual(["diagram"]);
    const own = strengthen("frequency and amplitude of a wave", plan([badge(1), { kind: "wave", numbers: [2, 3, 1, 6] }]));
    expect(kinds(own)).toEqual(["wave"]);
    expect(own.scenes[0].picture!.numbers).toEqual([2, 3, 1, 6]);
    expect(own.scenes[0].id).toBe(1);
    expect([own.scenes[0].title, own.insight]).toEqual(["Amplitude and frequency", expect.stringContaining("how many pass each second")]);
  });

  it("drops filler only when something better is left", () => {
    expect(kinds(strengthen("tea", plan([badge(1), badge(2)])))).toEqual(["flow", "flow"]);
    expect(kinds(strengthen("tea", plan([badge(1), TOLD[0], null, flow, { ...flow, layout: "line" }])))).toEqual(["timeline", "flow"]);
    expect(kinds(strengthen("tea", plan([TOLD[0], null], { equations: ["E = mc^2"] })))).toEqual(["timeline", "-"]);
  });

  it("tells the planner which picture a request calls for, and notices when it is missing", () => {
    expect(wantedKinds("causes of the english civil war")).toEqual(["causes"]);
    expect(wantedKinds("compare a frog and a toad")).toEqual(["compare"]);
    expect(wantedKinds("a short story about tea")).toEqual([]);
    expect(planUserPrompt({ prompt: "timeline of the tudors", options })).toMatch(/CALLS FOR THIS PICTURE.*timeline/);
    expect(planUserPrompt({ prompt: "a short story about tea", options })).not.toMatch(/CALLS FOR/);
    expect(missesPicture("timeline of the tudors", plan([flow]))).toBe(true);
    expect(missesPicture("timeline of the tudors", plan([TOLD[0]]))).toBe(false);
    expect(missesPicture("a short story about tea", plan([flow]))).toBe(false);
  });

  it("keeps the picture that was called for and only what supports it", () => {
    const again = { ...TOLD[1], items: TOLD[1].items.slice(0, 2) };
    const padded = plan([flow, TOLD[1], again, { kind: "diagram", subject: "plantcell" }, TOLD[0], null]);
    expect(kinds(strengthen("how the population has grown", padded))).toEqual(["chart", "timeline"]);
    const forces = COUNTED.find(([n]) => n === "forces")![1];
    expect(kinds(strengthen("forces on a book", plan([forces, null, null], { equations: ["F = 0"] })))).toEqual(["forces"]);
  });

  it("makes a lesson on its own topics with no model at all", () => {
    const lesson = planWithoutModel("how do volcanoes erupt?")!;
    expect(lesson).toMatchObject({ title: "How do volcanoes erupt?", insight: expect.stringContaining("pressure") });
    expect(lesson.scenes.map((s) => [s.id, s.title, s.picture?.subject])).toEqual([[1, "How a volcano erupts", "volcano"]]);
    expect(planWithoutModel("solve 5x + 2 = 2x + 14")!.scenes[0].picture!.kind).toBe("balance");
    expect(planWithoutModel("the fall of Rome")).toBeNull();
  });

  it("asks for a missing picture on its own, with an example that can be drawn", () => {
    for (const q of ["timeline of x", "causes of x", "compare x and y", "population of x", "social pyramid of x", "layers of x", "ph of x", "forces on x", "x is thrown"]) {
      const [kind] = wantedKinds(q);
      const ask = picturePrompt(kind, q, options)!;
      const example = JSON.parse(ask.system.split("\n").at(-1)!);
      expect(validatePicture(coercePicture(example.picture)!), kind).toMatchObject({ ok: true });
      expect(ask.system).toContain("-> " + kind + ".");
    }
    const out = withLead("timeline of the tudors", plan([null, null]), { title: "The Tudors", picture: TOLD[0] });
    expect(out.scenes.map((s) => [s.id, s.title, s.picture?.kind])).toEqual([[1, "The Tudors", "timeline"]]);
  });

  it("shows words, not stray numbers, in a row that is described", () => {
    const p = pic({ kind: "compare", unit: "mm", nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], items: [{ ...it1("Heat", 27, "Stable warm", "Extreme swings"), value2: 45 }, { ...it1("Rain", 2500, "Over 2,500 mm", "Under 20 mm"), value2: 20 }] });
    expect(call(p)).not.toContain("value=27");
    expect(call(p)).toContain("value=2500");
  });

  it("draws in a row only what its words name, and never what they say is missing", () => {
    const rows = [it1("Travel", undefined, "Walking or riding horses", "Railways and steam ships"), it1("Plants", undefined, "Dense trees", "Hardly any trees"), it1("Speed", undefined, "Slow", "Quick")];
    const c = call(pic({ kind: "compare", nodes: [{ id: "a", label: "Rainforest", prop: "person" }, { id: "b", label: "Later", prop: "robot" }], items: rows }))!;
    expect(c).toContain('prop="horse", prop2="steamtrain"');
    expect(c.match(/prop="tree"/g)).toHaveLength(2); // the side and its row; not "hardly any trees"
    expect(c).not.toMatch(/person|robot|prop2="tree"/);
  });

  it("closes a sum on the number line with that sum, not a rule that is sometimes false", () => {
    expect(planWithoutModel("3 - 7 on a number line")!.insight).toBe("Start at 3 and go 7 to the left. You pass zero and land on \u22124.");
    expect(planWithoutModel("-5 + 2 on a number line")!.insight).toBe("Start at \u22125 and go 2 to the right. You land on \u22123.");
  });

  it("knows the pictures every school uses by the way they are asked for", () => {
    const subject = (q: string) => plainlyAsksFor(q)?.subject || plainlyAsksFor(q)?.kind || null;
    expect(["what is an atom's nucleus", "structure of an atom", "why does the moon change shape", "layers of the atmosphere", "a food chain in a pond", "food chain in the ocean", "what is inside a computer", "supply and demand", "the structure of a story"].map(subject))
      .toEqual([null, "atom", "moon", "atmosphere", "pond", null, "computer", "market", "story"]);
    expect(plainlyAsksFor("what is 15 percent of £240")).toMatchObject({ kind: "percent", numbers: [240, 15] });
    expect(plainlyAsksFor("place value of 582")).toMatchObject({ kind: "place", numbers: [582] });
    expect(plainlyAsksFor("explain place value")).toMatchObject({ kind: "place", numbers: [347] });
    expect(plainlyAsksFor("70% of people agreed")).toBeNull();
  });

  it("never keeps a ready-made picture in a lesson about something else", () => {
    const pond = { kind: "diagram", subject: "pond" }, blood = { kind: "diagram", subject: "circulation" };
    const push = { kind: "forces", items: [{ label: "Push", text2: "right", value: 100 }, { label: "Friction", text2: "left", value: 100 }] };
    expect(kinds(strengthen("how do vaccines work", plan([blood, pond, TOLD[0]])))).toEqual(["timeline"]);
    // Nothing suitable left: an honest storyboard, not a wrong drawing, and the lesson is asked for again.
    const none = strengthen("how do vaccines work", plan([blood, pond]));
    expect(kinds(none)).toEqual(["-", "-"]);
    expect(lacksPicture("how do vaccines work", none)).toBe(true);
    expect(carries("how do vaccines work", pic(pond))).toMatch(/not about that/);
    expect(strays("why did the roman empire fall", pic(push))).toBe(true);
    expect(strays("why do things fall: gravity", pic(push))).toBe(false);
    const why = pic({ kind: "causes", items: ["Rivalry", "Alliances", "Spark", "War"].map((label) => ({ label, text: label })) });
    for (const q of ["causes of the first world war", "why did the roman empire fall", "the french revolution"]) expect([q, strays(q, why)]).toEqual([q, false]);
    const offered = anyPicturePrompt("why do earthquakes happen", options).system;
    expect(offered).not.toMatch(/-> (diagram|causes|circuit|particles|daynight)\b/);
    expect(offered).toMatch(/-> layers\./);
    expect(anyPicturePrompt("why did the roman empire fall", options).system).toMatch(/-> causes\./);
    for (const q of ["how does the sea wear away the coast", "why do earthquakes happen", "what causes rain"]) expect([q, strays(q, why)]).toEqual([q, true]);
    expect(strays("", pic(pond))).toBe(false); // attachments: the request is in the file
    // Every request that calls for one of them by name keeps it.
    const { requests, heldOut } = JSON.parse(fs.readFileSync("bench/requests.json", "utf8"));
    for (const { prompt } of [...requests, ...heldOut]) {
      const sure = plainlyAsksFor(prompt);
      if (sure) expect([prompt, strays(prompt, sure)]).toEqual([prompt, false]);
    }
  });

  it("takes the overclaim out of the closing line", () => {
    const said = (insight: string) => strengthen("ancient egypt", { ...plan([TOLD[0]]), insight }).insight;
    expect(said("Egypt was sustained entirely by the Nile.")).toBe("Egypt was sustained by the Nile.");
    expect(said("It was not entirely by chance.")).toBe("It was not entirely by chance.");
  });

  it("refuses a chart of equal values, and an arrow between two things as a whole lesson", () => {
    const same = pic({ kind: "chart", items: [{ label: "One", value: 1 }, { label: "Two", value: 1 }] });
    expect(validatePicture(same)).toMatchObject({ ok: false, reason: expect.stringMatching(/same/) });
    const two = pic({ kind: "flow", nodes: [{ id: "a", label: "House", prop: "house" }, { id: "b", label: "Sun", prop: "sun" }], links: [{ from: "b", to: "a", label: "warms" }] });
    expect(validatePicture(two).ok).toBe(true);
    expect(carries("tea", two)).toMatch(/two things/);
    expect(lacksPicture("tea", plan([two]))).toBe(true);
    // One graph among wishes does not carry a lesson; among working, it does.
    const graph = (n: number, extra: object = {}) => parsePlan({ title: "t", story: "s", scenes: Array.from({ length: n }, (_, i) => ({ id: i + 1, title: "t", goal: "g", ...(i ? extra : { interactive: { kind: "sort" } }) })) });
    expect(graph(3).scenes[0].interactive).toBeTruthy();
    expect(lacksPicture("how does a lever work", graph(4))).toBe(true);
    expect(lacksPicture("how does a lever work", graph(2))).toBe(false);
    expect(lacksPicture("what is a parabola", graph(4, { equations: ["y = x^2"] }))).toBe(false);
  });

  it("notices a storyboard with nothing to draw, and tells the lesson with pictures instead", () => {
    const words = plan([null, null]);
    expect(lacksPicture("how do vaccines work", words)).toBe(true);
    expect(lacksPicture("how do vaccines work", plan([badge(1), null]))).toBe(true);
    expect(lacksPicture("how do vaccines work", plan([TOLD[0], null]))).toBe(false);
    expect(lacksPicture("", words)).toBe(false); // attachments: the request is in the file
    const out = onlyPictures("how do vaccines work", words, [{ title: "First", picture: TOLD[0] }]);
    expect(out.scenes.map((s) => [s.title, s.picture?.kind])).toEqual([["First", "timeline"]]);
    expect(carries("tea", pic(badge(1)))).toMatch(/no drawing/);
    const ask = anyPicturePrompt("how do vaccines work", options).system;
    const examples = ask.split("\n").filter((l) => l.startsWith('{"title"')).map((l) => JSON.parse(l));
    expect(examples.map((e) => carries("", coercePicture(e.picture)!))).toEqual([null, null]);
  });

  it("uses its own wording for a web address, and no second comparison after a search", () => {
    const web = strengthen("what happens when you type a web address", plan([flow]));
    expect(web).toMatchObject({ insight: expect.stringContaining("looked up"), scenes: [{ title: "From an address to a page" }] });
    const compare = pic({ kind: "compare", nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], items: [it1("X", undefined, "one", "two"), it1("Y", undefined, "three", "four")] });
    expect(kinds(strengthen("binary search compared with linear search", plan([compare])))).toEqual(["search"]);
    expect(kinds(strengthen("compare a frog and a toad", plan([compare])))).toEqual(["compare"]);
  });

  it("has a line in the planner's guide for every kind", () => {
    const guide = planSystemPrompt();
    for (const k of PICTURE_KINDS) expect(guide, k).toContain("-> " + k);
    for (const d of DIAGRAM_NAMES) expect(guide, d).toContain(d);
  });
});

describe.skipIf(!python)("the renderer agrees", () => {
  it("computes the same answers", () => {
    const all = [...GOOD, ...COUNTED];
    const jobs = all.map(([, p, args]) => [validatePicture(p).ok && (validatePicture(p) as any).module, p.kind, args]);
    const run = spawnSync(python!, ["-c", "import sys, json\nsys.path.insert(0, 'renderer')\nimport picturekit, atlas\nprint('FACTS' + json.dumps([globals()[m].facts(k, **a) for m, k, a in json.loads(sys.stdin.read())]))"], {
      cwd: path.join(__dirname, ".."), input: JSON.stringify(jobs), encoding: "utf8", timeout: 90_000,
    });
    const facts = JSON.parse(run.stdout.split("FACTS")[1] ?? "null");
    expect(facts, run.stderr.slice(-600)).toHaveLength(all.length);
    all.forEach(([name, p], i) => (validatePicture(p) as any).facts.forEach((v: number, k: number) => expect(facts[i][k], name).toBeCloseTo(v, 9)));
  }, 100_000);
});

describe("filling in what a model leaves out", () => {
  it("draws what the label names when the model only said box", () => {
    const p = pic({ kind: "flow", nodes: [{ id: "a", label: "Vase breaks", prop: "box" }, { id: "b", label: "Parcel", prop: "box" }, { id: "d", label: "Nobita", prop: "box" }, { id: "c", label: "Bad painting", prop: "canvas" }],
      links: [{ from: "a", to: "b", label: "", carry: "" }] });
    expect(p.nodes.map((n) => n.prop)).toEqual(["vase", "box", "token", "painting"]);
  });
  it("draws an item only as what it is called", () => {
    const p = pic({ kind: "spectrum", numbers: [0, 14], items: [{ label: "Lemon juice", value: 2, prop: "apple" }, { label: "Bleach", value: 13, prop: "flask" }, { label: "Pure water", value: 7, prop: "drop" }, { label: "Gas works", value: 8, prop: "" }] });
    expect(p.items.map((x) => x.prop)).toEqual(["lemon", "", "drop", ""]);
  });
  it("titles a lesson from the request", () => {
    expect(titleFrom("create a short doraemon story")).toBe("A short doraemon story");
    expect(titleFrom("Please explain me how vaccines work. Keep it simple.")).toBe("How vaccines work");
    expect(titleFrom("why is the sky blue?")).toBe("Why is the sky blue?");
    expect(titleFrom("word ".repeat(40)).length).toBeLessThanOrEqual(71);
  });
});
