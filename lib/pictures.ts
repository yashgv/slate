/**
 * Pictures: scenes about real things (a balance, two trains, a tank, cubes),
 * drawn by the renderer's picturekit from a few numbers.
 *
 * This side decides whether the numbers make a picture that can be drawn
 * honestly, works out what it will show (for Math Checks), and emits the one
 * line of Python that draws it. tests/pictures.test.ts checks these values
 * against the ones the renderer computes for itself.
 */
import { Scene as SceneSpec, type Picture, type Plan, type Scene } from "./schema";

export type PictureVerdict =
  | { ok: true; module: "picturekit" | "atlas" | "diagrams"; call: string; facts: number[]; detail: string; checked: boolean }
  | { ok: false; reason: string };

type Drawn = Omit<Extract<PictureVerdict, { ok: true }>, "module">;
const no = (reason: string) => ({ ok: false as const, reason });
const int = (v: number) => Number.isInteger(v);
const short = (v: number) => String(Number(v.toFixed(2)));
const py = (v: number) => String(Number(v.toPrecision(10)));
const str = (s: string) => JSON.stringify(s);
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));

/** Plain characters only: \frac, \cdot, unicode minus and spaces gone. */
function tidy(s: string) {
  return s
    .replace(/\\d?frac\s*\{(\d+)\}\s*\{(\d+)\}/g, "$1/$2")
    .replace(/\\(cdot|times)|[*·×]/g, "")
    .replace(/\\left|\\right|[$\s]/g, "")
    .replace(/[−–]/g, "-")
    .replace(/²/g, "^2")
    .replace(/\^\{2\}/g, "^2");
}

/** "3x + 4 = x + 10" -> its four whole numbers and the letter; null if it is anything else. */
export function readLinear(equation: string): { a: number; b: number; c: number; d: number; name: string } | null {
  const sides = tidy(equation).split("=");
  if (sides.length !== 2) return null;
  let name = "";
  const read = (side: string): [number, number] | null => {
    if (!/^[+-]?(\d+[a-z]?|[a-z])([+-](\d+[a-z]?|[a-z]))*$/.test(side)) return null;
    let k = 0;
    let n = 0;
    for (const [, sign, digits, letter] of side.matchAll(/([+-]?)(\d*)([a-z]?)/g)) {
      if (!digits && !letter) continue;
      const v = (sign === "-" ? -1 : 1) * (digits ? Number(digits) : 1);
      if (letter) {
        if (name && name !== letter) return null;
        name = letter;
        k += v;
      } else n += v;
    }
    return [k, n];
  };
  const l = read(sides[0]);
  const r = read(sides[1]);
  return l && r && name ? { a: l[0], b: l[1], c: r[0], d: r[1], name } : null;
}

/** "(x + 2)(x + 3)" or "(x + 3)^2". */
export function readProduct(equation: string): { a: number; b: number; name: string } | null {
  const s = tidy(equation.split("=")[0]);
  const sq = s.match(/^\(([a-z])\+(\d+)\)\^2$/);
  if (sq) return { name: sq[1], a: Number(sq[2]), b: Number(sq[2]) };
  const p = s.match(/^\(([a-z])\+(\d+)\)\(([a-z])\+(\d+)\)$/);
  return p && p[1] === p[3] ? { name: p[1], a: Number(p[2]), b: Number(p[4]) } : null;
}

/** "1/2 + 2/5". */
export function readFractions(equation: string): { n1: number; d1: number; n2: number; d2: number; op: "+" | "-" } | null {
  const m = tidy(equation.split("=")[0]).match(/^(\d+)\/(\d+)([+-])(\d+)\/(\d+)$/);
  return m ? { n1: +m[1], d1: +m[2], op: m[3] as "+" | "-", n2: +m[4], d2: +m[5] } : null;
}

type Mover = Picture["movers"][number];
const where = (m: Mover, t: number) => m.start + m.speed * Math.max(0, t - m.delay);

/** When two movers are first level, as picturekit's _meeting works it out; null if never. */
function meeting([p, q]: Mover[]): number | null {
  if (!q || p.speed === q.speed) return null;
  const t = (q.start - q.speed * q.delay - (p.start - p.speed * p.delay)) / (p.speed - q.speed);
  if (t >= Math.max(p.delay, q.delay)) return t > 0 ? t : null;
  for (const [go, still] of [[p, q], [q, p]]) {
    const s = go.delay + (still.start - go.start) / go.speed;
    if (go.delay < s && s <= still.delay) return s;
  }
  return null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** 1939 with "Sept 1939" is two thirds of the way through the year, and a timeline to scale should show that. */
function when(value: number, words: string): number {
  if (!int(value)) return value;
  const m = MONTHS.findIndex((x) => new RegExp("\\b" + x, "i").test(words));
  const day = Number(words.match(/\b([12]?\d|3[01])(st|nd|rd|th)?\b/)?.[1] ?? 15);
  return m < 0 ? value : Number((value + (m + Math.min(day, 30) / 31) / 12).toFixed(3));
}

/** The pictures of renderer/atlas.py and renderer/diagrams.py; null for a kind they do not draw. */
function atlas(p: Picture, intro: string): Drawn | { ok: false; reason: string } | null {
  const say = ", intro=" + str(intro) + ")";
  const n = p.numbers;
  const dict = (pairs: [string, string | number | null | undefined][]) =>
    "dict(" + pairs.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => k + "=" + (typeof v === "number" ? py(v) : str(String(v)))).join(", ") + ")";
  const refuse = (reason: string) => ({ ok: false as const, reason });
  const told = "The facts come from the storyboard and are not checked.";
  const items = p.items;
  switch (p.kind) {
    case "timeline": {
      const events = items.filter((x) => x.value !== null).map((x) => ({ ...x, value: when(x.value!, x.text2 || x.label) }));
      if (events.length < 3) return refuse("a timeline needs at least three events, each with its year");
      if (events.some((x) => x.value < -10000 || x.value > 2100)) return refuse("a date on the timeline is out of range");
      events.sort((a, b) => a.value - b.value);
      if (events[0].value === events[events.length - 1].value) return refuse("every event on the timeline has the same date");
      return { ok: true, checked: false, facts: [], detail: `${events.length} events from ${Math.floor(events[0].value)} to ${Math.floor(events[events.length - 1].value)}, to scale. ${told}`,
        call: `timeline(self, [${events.map((x) => dict([["label", x.label], ["value", x.value], ["text2", x.text2], ["text", x.text], ["prop", x.prop === "token" ? "" : x.prop]])).join(", ")}]` + say };
    }
    case "chart": {
      const bars = items.filter((x) => x.value !== null);
      if (bars.length < 2) return refuse("a chart needs at least two values");
      if (bars.some((x) => x.value! < 0) || !bars.some((x) => x.value! > 0)) return refuse("a chart here shows amounts, which cannot be negative");
      if (bars.every((x) => x.value === bars[0].value)) return refuse("every value is the same, so a chart shows nothing");
      const years = bars.map((x) => Number(x.label.match(/^\D{0,4}(\d{3,4})$/)?.[1] ?? NaN));
      const line = bars.length >= 3 && years.every((y, i) => Number.isFinite(y) && (!i || y > years[i - 1]));
      return { ok: true, checked: false, facts: bars.map((x) => x.value!), detail: `${bars.length} values, drawn to scale from zero. ${told}`,
        call: `chart(self, [${bars.map((x, i) => dict([["label", x.label], ["value", x.value], ["text", x.text], ["at", line ? years[i] : null]])).join(", ")}], layout=${str(line ? "line" : "bars")}, unit=${str(p.unit)}` + say };
    }
    case "layers": {
      if (items.length < 2 || items.length > 7) return refuse("layers need two to seven parts");
      const sized = items.every((x) => (x.value ?? 0) > 0);
      return { ok: true, checked: false, facts: [], detail: `${items.length} layers${sized ? ", thickness to scale where it can be seen" : ""}. ${told}`,
        call: `layers(self, [${items.map((x) => dict([["label", x.label], ["value", sized ? x.value : null], ["text", x.text]])).join(", ")}], layout=${str(p.layout === "ring" ? "ring" : "stack")}, unit=${str(p.unit || "km")}` + say };
    }
    case "compare": {
      const [left, right] = p.nodes;
      if (!left || !right) return refuse("a comparison needs two things to compare");
      // "Stable warm" and "Extreme swings" say more than the 27 and 45 a model adds next to them.
      const said = (x: (typeof items)[number]) => Boolean(x.text && x.text2) && !/\d/.test(x.text + x.text2);
      const rows = items.map((x) => ({ ...x, both: !said(x) && x.value !== null && x.value2 !== null && Math.min(x.value, x.value2) >= 0 && Math.max(x.value, x.value2) > 0 }))
        .filter((x) => x.both || (x.text && x.text2)).slice(0, 5);
      if (rows.length < 2) return refuse("a comparison needs at least two rows, each filled in for both sides");
      // Drawn only when its name says so: a model offers a robot for "Binary" and a battery for "Non-renewable".
      const side = (x: typeof left) => dict([["label", x.label], ["prop", rowProp(x.label)]]);
      return { ok: true, checked: false, facts: [], detail: `${rows.length} differences side by side. ${told}`,
        call: `compare(self, ${side(left)}, ${side(right)}, [${rows.map((x) => dict([["label", x.label], ["text", x.text], ["text2", x.text2], ["value", x.both ? x.value : null], ["value2", x.both ? x.value2 : null], ["prop", x.both ? "" : rowProp(x.text)], ["prop2", x.both ? "" : rowProp(x.text2)]])).join(", ")}], unit=${str(p.unit)}` + say };
    }
    case "spectrum": {
      const ph = /\bph\b/i.test(p.unit + " " + p.equation) || (n[0] === 0 && n[1] === 14);
      const placed = items.filter((x) => x.value !== null).slice(0, 7);
      if (placed.length < 2) return refuse("a scale needs at least two things to place on it");
      const [lo, hi] = ph ? [0, 14] : n.length >= 2 ? n : [NaN, NaN];
      if (!(hi > lo)) return refuse("a scale needs a lowest and a highest value");
      if (placed.some((x) => x.value! < lo || x.value! > hi)) return refuse("something on the scale is off its end");
      return { ok: true, checked: false, facts: [], detail: `${placed.length} things placed from ${short(lo)} to ${short(hi)}. ${told}`,
        call: `spectrum(self, [${placed.map((x) => dict([["label", x.label], ["value", x.value], ["text", x.text], ["prop", x.prop === "token" || x.prop === "box" ? "" : x.prop]])).join(", ")}], ${py(lo)}, ${py(hi)}, name=${str(ph ? "" : p.unit)}` + say };
    }
    case "pyramid":
      if (items.length < 3 || items.length > 6) return refuse("a pyramid needs three to six levels");
      return { ok: true, checked: false, facts: [], detail: `${items.length} levels, few at the top and many at the bottom. ${told}`,
        call: `pyramid(self, [${items.map((x) => dict([["label", x.label], ["text", x.text], ["prop", x.prop === "token" || x.prop === "box" ? "" : x.prop]])).join(", ")}]` + say };
    case "causes":
      if (items.length < 4) return refuse("causes need at least two that build up, then the spark, then what it set off");
      return { ok: true, checked: false, facts: [], detail: `${items.length - 2} long-term causes, a spark and what followed. ${told}`,
        call: `causes(self, [${[...items.slice(0, -2).slice(0, 5), ...items.slice(-2)].map((x) => dict([["label", x.label], ["text", x.text], ["prop", x.prop]])).join(", ")}]` + say };
    case "numberline": {
      const typed = p.equation.replace(/[−–]/g, "-").replace(/\s/g, "").split("=")[0].match(/^(-?\d+)((?:[+-]\d+)+)$/);
      const [start, ...moves] = typed ? [Number(typed[1]), ...(typed[2].match(/[+-]\d+/g) ?? []).map(Number)] : n;
      if (start === undefined || !moves.length || moves.length > 3) return refuse("a number line needs a start and one to three steps, such as 3 - 7");
      if (![start, ...moves].every((v) => int(v) && Math.abs(v) <= 60) || moves.some((v) => v === 0)) return refuse("the steps on a number line are whole numbers up to 60");
      const end = start + moves.reduce((a, b) => a + b, 0);
      return { ok: true, checked: true, facts: [end], detail: `${start}${moves.map((m) => (m < 0 ? " − " : " + ") + Math.abs(m)).join("")} = ${end}.`,
        call: `numberline(self, ${start}, [${moves.join(", ")}])` };
    }
    case "mean": {
      const v = (n.length ? n : items.map((x) => x.value ?? NaN)).slice(0, 8);
      if (v.length < 2 || v.some((x) => !(x >= 0 && x <= 1000)) || new Set(v).size < 2) return refuse("the mean picture needs two to eight amounts that are not all the same");
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      return { ok: true, checked: true, facts: [m], detail: `(${v.map(short).join(" + ")}) ÷ ${v.length} = ${short(m)}.`, call: `mean(self, [${v.map(py).join(", ")}])` };
    }
    case "triangle": {
      const [a = 60, b = 50] = n;
      if (Math.min(a, b) < 25 || a + b > 150) return refuse("the triangle's first two angles must each be at least 25° and leave 30° for the third");
      return { ok: true, checked: true, facts: [180 - a - b], detail: `${short(a)}° + ${short(b)}° + ${short(180 - a - b)}° = 180°.`, call: `triangle(self, ${py(a)}, ${py(b)})` };
    }
    case "bits": {
      const v = n[0];
      if (!int(v) || v < 1 || v > 255) return refuse("binary lamps show whole numbers from 1 to 255");
      return { ok: true, checked: true, facts: [...v.toString(2)].map(Number), detail: `${v} is ${v.toString(2)} in binary.`, call: `bits(self, ${v})` };
    }
    case "percent": {
      const [amount, part] = n;
      if (!(amount > 0 && amount <= 1e6) || !int(part) || part < 1 || part > 100) return refuse("a percentage needs an amount above zero and a whole percent from 1 to 100");
      const answer = (amount * part) / 100;
      return { ok: true, checked: true, facts: [answer], detail: `${part}% of ${short(amount)} = ${short(answer)}.`, call: `percent(self, ${py(amount)}, ${py(part)}` + say };
    }
    case "place": {
      const v = n[0];
      if (!int(v) || v < 10 || v > 999) return refuse("place value blocks show whole numbers from 10 to 999");
      const worth = [...String(v)].map((c, i, all) => Number(c) * 10 ** (all.length - 1 - i));
      return { ok: true, checked: true, facts: worth, detail: `${worth.filter(Boolean).join(" + ")} = ${v}.`, call: `place(self, ${v}` + say };
    }
    case "search": {
      const count = int(n[0]) && n[0] >= 8 && n[0] <= 16 ? n[0] : 16;
      const place = int(n[1]) && n[1] >= 1 && n[1] <= count ? n[1] : count - 2;
      let [lo, hi, looks] = [0, count - 1, 0];
      for (;;) {
        const mid = Math.floor((lo + hi) / 2);
        looks++;
        if (mid === place - 1) break;
        if (mid < place - 1) lo = mid + 1;
        else hi = mid - 1;
      }
      return { ok: true, checked: true, facts: [place, looks], detail: `One by one takes ${place} looks; halving takes ${looks}.`, call: `search(self, ${count}, ${place})` };
    }
    case "cipher": {
      const word = p.equation.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 8);
      const message = word.length >= 2 ? word : "HELLO";
      const shift = int(n[0]) && n[0] >= 1 && n[0] <= 25 ? n[0] : 3;
      const out = [...message].map((c) => (c.charCodeAt(0) - 65 + shift) % 26);
      return { ok: true, checked: true, facts: out, detail: `${message} with key ${shift} becomes ${out.map((c) => String.fromCharCode(65 + c)).join("")}.`, call: `cipher(self, ${str(message)}, ${shift})` };
    }
    case "loop": {
      const times = int(n[0]) && n[0] >= 2 && n[0] <= 12 ? n[0] : 6;
      return { ok: true, checked: true, facts: [], detail: `Two lines, run ${times} times.`, call: `loop(self, ${times}, ${str(p.item && p.item !== "token" ? p.item : "star")})` };
    }
    case "circuit": {
      const bulbs = n[0] === 3 ? 3 : 2;
      const layout = p.layout === "series" || p.layout === "parallel" ? p.layout : "both";
      return { ok: true, checked: true, facts: [], detail: `${bulbs} equal bulbs: in series each gives 1/${bulbs * bulbs} of the light it gives in parallel.`, call: `circuit(self, ${bulbs}, ${str(layout)})` };
    }
    case "forces": {
      const list = items.map((x) => ({ ...x, way: (x.text2 + " " + x.text).toLowerCase().match(/\b(up|down|left|right)/)?.[1] })).filter((x) => (x.value ?? 0) > 0 && x.way).slice(0, 4);
      if (!list.length || list.length < Math.min(items.length, 4)) return refuse("each force needs a size and a direction: up, down, left or right");
      const net = [0, 0];
      for (const f of list) net[f.way === "left" || f.way === "right" ? 0 : 1] += f.value! * (f.way === "left" || f.way === "down" ? -1 : 1);
      const left = Math.hypot(net[0], net[1]);
      return { ok: true, checked: true, facts: net, detail: left < 1e-9 ? "The forces cancel: balanced." : `${short(left)} ${p.unit || "N"} is left over.`,
        call: `forces(self, [${list.map((f) => dict([["label", f.label], ["value", f.value], ["text", f.way], ["caption", /^(up|down|left|right)$/i.test(f.text) ? "" : f.text]])).join(", ")}], item=${str(p.item || "box")}, unit=${str(p.unit || "N")}` + say };
    }
    case "wave": {
      const ok = n.length >= 4 && n[0] > 0 && n[2] > 0 && n[0] !== n[2] && n[1] !== n[3] && [n[1], n[3]].every((f) => int(f) && f >= 1 && f <= 8) && Math.max(n[0], n[2]) / Math.min(n[0], n[2]) <= 5;
      const [a1, f1, a2, f2] = ok ? n : [1, 2, 2, 5];
      return { ok: true, checked: true, facts: [], detail: `Amplitude ${short(a1)} to ${short(a2)}, then frequency ${f1} Hz to ${f2} Hz.`, call: `wave(self, ${py(a1)}, ${f1}, ${py(a2)}, ${f2})` };
    }
    case "daynight":
      return { ok: true, checked: true, facts: [], detail: "One turn of the Earth, with one person's sky. Slate's own drawing and wording.", call: "daynight(self)" };
    case "particles":
      return { ok: true, checked: true, facts: [], detail: "Solid, liquid and gas. Slate's own drawing and wording.", call: "particles(self)" };
    case "diagram":
      if (!p.subject) return refuse("there is no drawing of that");
      return { ok: true, checked: true, facts: [], detail: "Slate's own drawing and wording.", call: `diagram(self, ${str(p.subject)})` };
    default:
      return null;
  }
}

export function validatePicture(p: Picture, intro = ""): PictureVerdict {
  const other = atlas(p, intro);
  if (other) return other.ok ? { ...other, module: p.kind === "diagram" ? "diagrams" : "atlas" } : other;
  const v = numbers(p, intro);
  return v.ok ? { ...v, module: "picturekit" } : v;
}

/** The number problems of renderer/picturekit.py. */
function numbers(p: Picture, intro: string): Drawn | { ok: false; reason: string } {
  const say = ", intro=" + str(intro) + ")";
  const n = p.numbers;
  switch (p.kind) {
    case "balance": {
      const e = readLinear(p.equation);
      if (!e) return no("a balance needs a linear equation with whole numbers, such as 3x + 4 = x + 10");
      const { a, b, c, d } = e;
      if (Math.min(a, b, c, d) < 0) return no("a scale cannot hold a negative weight");
      if (a > 6 || c > 6 || b > 20 || d > 20) return no("more bags or weights than fit on the scale");
      if (a === c) return no("the unknown cancels, so there is nothing to find");
      const x = (d - b) / (a - c);
      if (!int(x) || x < 1) return no("one bag would weigh " + short(x) + ", which whole weights cannot show");
      return { ok: true, facts: [x], checked: true, detail: `${e.name} = ${x} balances: both sides come to ${a * x + b}.`,
        call: `balance(self, ${a}, ${b}, ${c}, ${d}, name=${str(e.name)}` + say };
    }
    case "journey": {
      const movers = p.movers.slice(0, 2);
      if (!movers.length) return no("a journey needs something that moves");
      if (movers.some((m) => m.speed === 0)) return no("something in the journey never moves");
      const together = meeting(movers);
      let time = n[0] > 0 ? n[0] : 0;
      // The point of two movers is where they meet: keep the clock running until they do.
      if (together && together > time && (!time || together <= 4 * time)) time = Math.ceil(together * 1.2);
      if (!(time > 0) || time > 1000) return no("a journey needs a length of time");
      if (movers.some((m) => m.delay >= time)) return no("something sets off after the journey ends");
      if (movers.some((m) => m.start < 0 || where(m, time) < -1e-9)) return no("the journey runs off the start of the road");
      const meets = together && together <= time ? together : null;
      const unit = p.unit || "km";
      const tu = p.timeUnit || "h";
      const list = movers.map((m) => `dict(name=${str(m.name)}, prop=${str(m.prop)}, start=${py(m.start)}, speed=${py(m.speed)}, delay=${py(m.delay)})`);
      return { ok: true, checked: true, facts: meets ? [meets, where(movers[0], meets)] : [],
        detail: meets
          ? `they meet after ${short(meets)} ${tu}, ${short(where(movers[0], meets))} ${unit} along.`
          : movers.map((m) => `${m.name} goes from ${short(m.start)} to ${short(where(m, time))} ${unit} in ${short(time)} ${tu}`).join("; ") + ".",
        call: `journey(self, [${list.join(", ")}], ${py(time)}, unit=${str(unit)}, time_unit=${str(tu)}` + say };
    }
    case "throw": {
      const [height = 0, speed = 0, g = 10] = n;
      if (height < 0 || height > 500 || speed < 0 || speed > 200 || !(g > 0 && g <= 30)) return no("the throw's height, speed or gravity is out of range");
      if (height + speed === 0) return no("nothing is thrown or dropped");
      const top = speed / g;
      const peak = height + (speed * speed) / (2 * g);
      const land = (speed + Math.sqrt(speed * speed + 2 * g * height)) / g;
      return { ok: true, checked: true, facts: [top, peak, land],
        detail: `highest at ${short(top)} s (${short(peak)} ${p.unit || "m"}), lands at ${short(land)} s, with gravity ${short(g)}.`,
        call: `throw(self, ${py(height)}, ${py(speed)}, ${py(g)}, item=${str(p.item || "ball")}, unit=${str(p.unit || "m")}` + say };
    }
    case "fill": {
      const [cap = 0, start = 0, inn = 0, out = 0] = n;
      if (!(cap > 0) || start < 0 || start > cap || inn < 0 || out < 0) return no("the tank's size, level or rates do not make sense");
      const net = inn - out;
      if (net === 0) return no("as much goes in as comes out, so the level never changes");
      if (net > 0 ? start >= cap : start <= 0) return no(net > 0 ? "the tank is already full" : "the tank is already empty");
      const time = net > 0 ? (cap - start) / net : start / -net;
      const tu = p.timeUnit || "min";
      return { ok: true, checked: true, facts: [time], detail: `${net > 0 ? "full" : "empty"} after ${short(time)} ${tu}.`,
        call: `fill(self, ${py(cap)}, ${py(start)}, ${py(inn)}, ${py(out)}, unit=${str(p.unit || "litres")}, time_unit=${str(tu)}` + say };
    }
    case "blocks": {
      const [l, w, h] = n;
      if (n.length < 3 || ![l, w, h].every((v) => int(v) && v >= 1 && v <= 6)) return no("blocks need three whole lengths from 1 to 6");
      return { ok: true, checked: true, facts: [l * w * h], detail: `${l} × ${w} × ${h} = ${l * w * h} cubes.`,
        call: `blocks(self, ${l}, ${w}, ${h}, unit=${str(p.unit || "cm")}` + say };
    }
    case "tiles": {
      const e = readProduct(p.equation);
      if (!e) return no("tiles need a product such as (x + 2)(x + 3)");
      if (Math.min(e.a, e.b) < 1 || Math.max(e.a, e.b) > 6) return no("tiles show whole numbers from 1 to 6");
      return { ok: true, checked: true, facts: [e.a + e.b, e.a * e.b],
        detail: `the pieces add up to ${e.name}² + ${e.a + e.b}${e.name} + ${e.a * e.b}.`,
        call: `tiles(self, ${e.a}, ${e.b}, name=${str(e.name)}` + say };
    }
    case "fraction": {
      const e = readFractions(p.equation);
      if (!e) return no("fraction bars need a sum such as 1/2 + 2/5");
      const { n1, d1, n2, d2, op } = e;
      if (![n1, d1, n2, d2].every((v) => v >= 1) || n1 > d1 || n2 > d2 || d1 > 12 || d2 > 12) return no("fraction bars show fractions up to one whole, with denominators to 12");
      const cut = (d1 * d2) / gcd(d1, d2);
      if (cut > 24) return no("the common pieces would be too thin to count");
      const top = (n1 * cut) / d1 + ((op === "+" ? 1 : -1) * (n2 * cut)) / d2;
      if (top <= 0) return no("the answer is not above zero");
      const g = gcd(top, cut);
      return { ok: true, checked: true, facts: [top / g, cut / g],
        detail: `${top}/${cut}${g > 1 ? " = " + (cut / g === 1 ? top / g : top / g + "/" + cut / g) : ""}.`,
        call: `fraction(self, ${n1}, ${d1}, ${n2}, ${d2}, ${str(op)}` + say };
    }
    case "flow": {
      const ids = new Set(p.nodes.map((x) => x.id));
      if (p.nodes.length < 2) return no("a flow needs at least two parts");
      if (ids.size !== p.nodes.length) return no("two parts of the flow have the same name");
      const links = p.links.filter((l) => l.from !== l.to && ids.has(l.from) && ids.has(l.to));
      if (!links.length) return no("nothing in the flow is connected");
      const nodes = p.nodes.map((x) => `dict(id=${str(x.id)}, label=${str(x.label)}, prop=${str(x.prop)})`);
      const arrows = links.map((l) => `{"from": ${str(l.from)}, "to": ${str(l.to)}, "label": ${str(l.label)}, "carry": ${str(l.carry)}}`);
      return { ok: true, checked: false, facts: [], detail: `${p.nodes.length} parts and ${links.length} steps. What each step says is not checked.`,
        call: `flow(self, [${nodes.join(", ")}], [${arrows.join(", ")}], layout=${str(p.layout)}` + say };
    }
    default:
      return no("there is no such picture");
  }
}

/**
 * Small models like to show the same picture under four different titles.
 * Keep the first of each; captions and equations never change what is drawn.
 */
export function dropRepeats(plan: Plan): Plan {
  const seen = new Set<string>();
  const scenes = plan.scenes.filter((s) => {
    if (!s.picture) return true;
    const v = validatePicture(s.picture);
    if (!v.ok) return true;
    if (seen.has(v.call)) return false;
    seen.add(v.call);
    return true;
  });
  return scenes.length === plan.scenes.length ? plan : { ...plan, scenes: scenes.map((s, i) => ({ ...s, id: i + 1 })) };
}

// ---------------------------------------------------------------------------
// Is the storyboard about what was asked?
// ---------------------------------------------------------------------------

const FILLER = new Set(("a an the of to in on for and or with by from at is are be was it its this that these those as into about how why what when where which who " +
  "can could should would will do does did please make create build generate draw give show tell explain explaining explanation understand understanding teach learn learning help want need " +
  "me my i you your we our us video animation animated animate lesson story short small long quick simple easy brief episode second seconds minute minutes sec min " +
  "visual visually visualise visualize picture example examples step steps using use between find finding solve solving question problem work works working basic basics introduction intro " +
  "very really just some any more most new good best than then also like following consider given each every one two three").split(" "));

const stem = (w: string) => w.slice(0, 5);
const words = (s: string) => (s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").match(/[a-z]{3,}/g) ?? []);

/**
 * Small models sometimes answer a request with a storyboard copied from their
 * instructions ("a short Doraemon story" came back as five calculus scenes).
 * True when the request names a subject and nothing in the storyboard does.
 */
export function offTopic(request: string, plan: Plan): boolean {
  const asked = [...new Set(words(request).filter((w) => !FILLER.has(w)))];
  if (!asked.length) return false;
  const scene = (s: Scene) => [s.title, s.goal, s.visual, s.narration, ...s.equations, ...s.objects.map((o) => o.content),
    ...(s.picture ? [...s.picture.nodes.map((x) => x.label), ...s.picture.links.map((l) => l.label), ...s.picture.movers.map((m) => m.name), ...s.picture.items.flatMap((x) => [x.label, x.text]), s.picture.subject, s.picture.item, s.picture.unit] : [])].join(" ");
  const said = new Set(words([plan.title, plan.story, plan.insight, ...plan.notation.map((x) => x.meaning), ...plan.scenes.map(scene)].join(" ")).map(stem));
  return !asked.some((w) => said.has(stem(w)));
}

// ---------------------------------------------------------------------------
// The picture a request plainly asks for
// ---------------------------------------------------------------------------

const PIC: Picture = { kind: "flow", equation: "", numbers: [], items: [], subject: "", movers: [], nodes: [], links: [], layout: "line", item: "", unit: "", timeUnit: "" };
const WORDS: Record<string, string> = { half: "1/2", third: "1/3", quarter: "1/4", fifth: "1/5", sixth: "1/6", eighth: "1/8", tenth: "1/10" };

/** Told in the order it happens, in Slate's own words. */
const WEB: Picture = {
  ...PIC, kind: "flow",
  nodes: [{ id: "you", label: "Your browser", prop: "laptop" }, { id: "names", label: "Name server", prop: "book" }, { id: "site", label: "Web server", prop: "server" }],
  links: [
    { from: "you", to: "names", label: "First it asks: which number belongs to this name?", carry: "letter" },
    { from: "names", to: "you", label: "The answer is an IP address: a number for one computer.", carry: "key" },
    { from: "you", to: "site", label: "The browser asks that computer for the page.", carry: "letter" },
    { from: "site", to: "you", label: "The page comes back in small pieces called packets.", carry: "document" },
  ],
};

/** Heading and last line for the pictures whose wording is Slate's own, so a model's looser words do not frame them. */
const OWN: Record<string, { title: string; insight: string }> = {
  daynight: { title: "Why we have day and night", insight: "The Earth spins once every 24 hours. Facing the Sun is day; facing away is night." },
  particles: { title: "Solid, liquid, gas", insight: "The same particles: held in place in a solid, sliding in a liquid, flying free in a gas." },
  circuit: { title: "Two ways to wire bulbs", insight: "In series, one break stops everything. In parallel, each bulb has a loop of its own." },
  wave: { title: "Amplitude and frequency", insight: "Amplitude is how tall the wave is. Frequency is how many pass each second." },
  search: { title: "Two ways to search", insight: "In a sorted list, halving beats looking one by one. The longer the list, the more it wins." },
  bits: { title: "Writing a number with lamps", insight: "Binary makes every number by switching 1, 2, 4, 8 and so on, on or off." },
  cipher: { title: "Keeping a message secret", insight: "The key scrambles the message. Without the right key, it stays scrambled." },
  loop: { title: "What a loop does", insight: "Write the steps once, and let the computer repeat them." },
  triangle: { title: "Three corners, one straight line", insight: "The corners of any flat triangle fit together into a straight line: 180°." },
  mean: { title: "What the mean tells you", insight: "The mean is what each would have if the total were shared out equally." },
  plantcell: { title: "Inside a plant cell", insight: "Every part has a job, and three of them are missing from animal cells." },
  volcano: { title: "How a volcano erupts", insight: "Gas in the magma builds up pressure until it bursts out at the top." },
  river: { title: "From source to mouth", insight: "A river starts steep, narrow and shallow. It ends flat, wide and deep." },
  circulation: { title: "The heart is two pumps", insight: "One side sends blood to the lungs, the other sends it round the body." },
  leaf: { title: "How a leaf makes food", insight: "Light joins water and carbon dioxide into sugar. Oxygen is left over." },
  atom: { title: "Inside an atom", insight: "A tiny heavy nucleus of protons and neutrons, with light electrons around it. The rest is empty space." },
  moon: { title: "Why the Moon changes shape", insight: "Half the Moon is always lit. As it goes round us, we see more or less of that half." },
  atmosphere: { title: "Five layers of air", insight: "The higher you go, the thinner the air. Nearly all weather stays in the lowest layer." },
  pond: { title: "A food chain in a pond", insight: "Energy goes from the Sun to plants, and on to whatever eats them. Most of it is lost on the way." },
  computer: { title: "Inside a computer", insight: "Storage keeps things, memory holds what is in use, and the processor does the work." },
  market: { title: "How a price is set", insight: "The price settles where people want to buy just as much as others want to sell." },
  story: { title: "The shape of a story", insight: "The tension climbs to one turning point, then the problem is solved." },
  web: { title: "From an address to a page", insight: "The name is looked up to find an address. Then the page is fetched from it." },
  earth: { title: "Inside the Earth", insight: "A thin crust, a thick mantle, a liquid outer core and a solid inner core." },
};

/** "3 - 7" in words. Taking away is not always a move to the left, so the line is about this sum only. */
function walked(p: Picture): { title: string; insight: string } | undefined {
  const m = p.equation.replace(/\s+/g, "").replace(/[−–]/g, "-").match(/^(-?\d+)([+-])(\d+)$/);
  if (!m) return undefined;
  const from = Number(m[1]), by = Number(m[3]), to = m[2] === "+" ? from + by : from - by;
  const say = (v: number) => String(v).replace("-", "\u2212");
  return { title: "", insight: `Start at ${say(from)} and go ${by} to the ${m[2] === "+" ? "right" : "left"}. You ${from * to < 0 ? "pass zero and " : ""}land on ${say(to)}.` };
}

/** The drawing a row of a comparison names in its own words, or "". "No trees" is not a tree. */
const ROW: [RegExp, Picture["nodes"][number]["prop"]][] = [
  [/\bhorse/, "horse"], [/\bsteam|\brailway|\brailroad|\blocomotive/, "steamtrain"], [/\bfactor(y|ies)\b/, "factory"], [/\bby hand\b|\bhand.?(made|tools?)\b|\bhandmade\b/, "hand"],
  [/\bcit(y|ies)\b|\burban\b/, "city"], [/\bfarm|\brural\b|\bcountryside\b/, "farm"], [/\bcact(us|i)\b|\bdeserts?\b/, "cactus"], [/\btrees?\b|\b(rain)?forests?\b/, "tree"],
  [/\bwind (power|energy|farms?|turbines?)\b|\bwind\b.*\b(solar|hydro)|\b(solar|hydro)\w*\b.*\bwind\b/, "windturbine"], [/\bcoal\b/, "coal"], [/\boil\b/, "oil"], [/\brainy?\b|\brainfall\b/, "rain"], [/\bsun(ny|light)?\b/, "sun"], [/\bmoon\b/, "moon"], [/\bclouds?\b/, "cloud"], [/\bships?\b|\bboats?\b/, "boat"], [/\btrains?\b/, "train"], [/\bcars?\b/, "car"],
  [/\bbicycles?\b|\bbikes?\b/, "bike"], [/\b(aero|air)?planes?\b/, "plane"], [/\bphones?\b/, "phone"], [/\bcomputers?\b|\blaptops?\b/, "laptop"], [/\bletters?\b/, "letter"], [/\bbooks?\b/, "book"],
  [/\bschools?\b/, "school"], [/\blungs?\b/, "lungs"], [/\bhearts?\b/, "heart"], [/\bfish\b/, "fish"], [/\bbirds?\b/, "bird"], [/\bdogs?\b/, "dog"], [/\bcats?\b/, "cat"], [/\bmountains?\b/, "mountain"],
  [/\bseas?\b|\boceans?\b/, "sea"], [/\blea(f|ves)\b/, "leaf"], [/\bbatter(y|ies)\b/, "battery"], [/\bcoins?\b/, "coin"],
];
function rowProp(text: string): string {
  const t = text.toLowerCase();
  if (/\b(no|not|never|without|none|few|fewer|little|less|lacks?|lost|rare|rarely|hardly|instead)\b/.test(t)) return "";
  // The thing named first is the one the words are about.
  const found = ROW.map(([re, name]) => ({ at: t.search(re), name })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0];
  return found?.name ?? "";
}

/**
 * Some requests name something Slate can draw exactly. Those pictures do not
 * depend on a model noticing. Deliberately narrow: a wrong guess here would put
 * the wrong picture first, so each rule needs the topic itself, not a hint of it.
 */
export function plainlyAsksFor(request: string): Picture | null {
  const q = request.toLowerCase().replace(/[−–]/g, "-").replace(/\s+/g, " ");
  const is = (p: Partial<Picture>): Picture => ({ ...PIC, ...p });
  const good = (p: Picture) => (validatePicture(p).ok ? p : null);

  if (/day and night|night and day/.test(q)) return is({ kind: "daynight" });
  if (/photosynth/.test(q)) return is({ kind: "diagram", subject: "leaf" });
  if (/plant cell/.test(q)) return is({ kind: "diagram", subject: "plantcell" });
  if (/volcano|volcanic/.test(q)) return is({ kind: "diagram", subject: "volcano" });
  if (/(layers|structure|inside) of the earth\b|earth'?s (layers|structure)/.test(q)) return is({ kind: "diagram", subject: "earth" });
  if (/\b(inside|structure of|parts of|model of) (an |the )?atoms?\b|\batomic structure\b/.test(q)) return is({ kind: "diagram", subject: "atom" });
  if (/phases? of (the )?moon|moon('s)? phases?|lunar phases?|why does the moon change/.test(q)) return is({ kind: "diagram", subject: "moon" });
  if (/(layers|structure) of the atmosphere|atmosphere'?s layers|atmospheric layers/.test(q)) return is({ kind: "diagram", subject: "atmosphere" });
  if (/\bfood chains?\b/.test(q) && !/ocean|sea|desert|woodland|forest|savann|arctic|food web/.test(q)) return is({ kind: "diagram", subject: "pond" });
  if (/\b(inside|parts of|components of) (of )?(a |the )?(computer|pc)\b/.test(q)) return is({ kind: "diagram", subject: "computer" });
  if (/\bsupply and demand\b|\bdemand and supply\b/.test(q)) return is({ kind: "diagram", subject: "market" });
  if (/\brising action\b|\bstory (arc|structure|mountain)\b|\bstructure of a story\b|\bplot (diagram|structure)\b/.test(q)) return is({ kind: "diagram", subject: "story" });
  const share = q.match(/\b(\d{1,3}) ?(?:%|per ?cent) of (?:£|\$|€)?(\d+(?:\.\d+)?)\b/);
  if (share) {
    const p = good(is({ kind: "percent", numbers: [Number(share[2]), Number(share[1])] }));
    if (p) return p;
  }
  if (/\bplace value\b|\bhundreds,? tens and (ones|units)\b/.test(q)) return good(is({ kind: "place", numbers: [Number(q.match(/\b\d{2,3}\b/)?.[0] ?? 347)] }));
  if (/\briver/.test(q) && /source|mouth|course|upper|lower|long profile/.test(q)) return is({ kind: "diagram", subject: "river" });
  if (/circulatory|double circulation|blood (goes|flows|moves|travels|gets|is pumped)|how (does |do )?(the |your )?hearts? (work|pump)/.test(q)) return is({ kind: "diagram", subject: "circulation" });
  if (/solids?,? .*liquids?.* gas|states of matter|particle (model|theory)/.test(q)) return is({ kind: "particles" });
  if (/series/.test(q) && /parallel/.test(q) && /circuit|bulb|wir/.test(q)) return is({ kind: "circuit", layout: "both" });
  if (/amplitude/.test(q) && /frequency/.test(q)) return is({ kind: "wave" });
  if (/(binary|linear) search/.test(q)) return is({ kind: "search" });
  if (/binary/.test(q)) return good(is({ kind: "bits", numbers: [Number(q.match(/\b\d{1,3}\b/)?.[0] ?? 13)] })) ?? is({ kind: "bits", numbers: [13] });
  if (/encrypt|cipher|cypher/.test(q)) return is({ kind: "cipher", equation: "HELLO", numbers: [3] });
  if (/\bloops?\b/.test(q) && /program|cod(e|ing)|python|scratch|repeat|javascript/.test(q)) return is({ kind: "loop", numbers: [6], item: "star" });
  if (/\bthe mean (of|value|average)\b|\bmean,? (median|mode)\b|\b(what|how)\b.*\b(the|an) average (of|is|tell|work)/.test(q)) {
    const given = [...q.matchAll(/\b\d{1,3}\b/g)].map((m) => Number(m[0])).slice(0, 8);
    return good(is({ kind: "mean", numbers: given.length >= 3 ? given : [2, 7, 3, 8] }));
  }
  if (/\b(type|enter|visit|open|load)s?\b.*\b(web ?address|url|web ?site|web ?page)\b|\bhow (do|does) (web ?sites?|web ?pages?|the (web|internet)) (load|work)/.test(q)) return WEB;
  if (/angles? .*triangle|triangle.* angles?/.test(q) && /180|sum|add/.test(q)) return is({ kind: "triangle", numbers: [60, 50] });

  if (/number ?line|negative/.test(q)) {
    const m = q.match(/-?\d+ ?[+-] ?\d+/);
    const p = m && good(is({ kind: "numberline", equation: m[0] }));
    if (p) return p;
  }
  const term = "(?:\\d*[a-z]|\\d+)";
  const side = term + "(?: ?[+-] ?" + term + ")*";
  const equation = q.match(new RegExp("(?<![a-z\\d])" + side + " ?= ?" + side + "(?![a-z\\d])"))?.[0];
  if (equation) {
    const p = good(is({ kind: "balance", equation }));
    if (p) return p;
  }
  const fractions = q.replace(/\b(?:an? |one )?(half|third|quarter|fifth|sixth|eighth|tenth)\b/g, (_, w) => WORDS[w]).match(/(\d+\/\d+) ?(plus|and|\+|minus|take away|-) ?(\d+\/\d+)/);
  if (fractions) return good(is({ kind: "fraction", equation: fractions[1] + (/plus|and|\+/.test(fractions[2]) ? " + " : " - ") + fractions[3] }));
  return null;
}

/** Words that say what kind of thing the learner has to see. The first match leads. */
const WANTS: [RegExp, Picture["kind"]][] = [
  [/\btime ?line\b|chronolog|key (dates|events)|\bin (the right )?order\b|\bhistory of\b/, "timeline"],
  [/\bcauses? of\b|\bwhat (caused|led to)\b|\bwhy did\b.*\b(start|begin|happen|fall|collapse|break out|end)\b/, "causes"],
  [/\bcompar|\bdiffer(ence|ences|s|ent)?\b|\bversus\b|\bvs\b|\bbefore and after\b|\bsimilarit|\badvantages and disadvantages\b/, "compare"],
  [/\bpopulation\b|\b(has|have) (grown|risen|fallen|changed|increased|decreased)\b|\bgrowth of\b|\bper (year|person|country)\b/, "chart"],
  [/\bwho had (the )?power\b|\bhierarchy\b|\bsocial (structure|classes|pyramid)\b|\bfeudal\b|\b(food|energy|ecological) pyramid\b|\btrophic\b/, "pyramid"],
  [/\blayers? of\b/, "layers"],
  [/\bph\b|\bspectrum\b|\bacids and (alkalis|bases)\b|\bscale of\b/, "spectrum"],
  [/\bforces? (on|acting|that act)\b|\bbalanced (and unbalanced )?forces\b|\bfree.body\b/, "forces"],
  [/\bthrown?\b|\bprojectile\b|\bdropped from\b/, "throw"],
];

/**
 * Pictures that teach one thing whatever the lesson is, and what a request has
 * to be about to have them. A small model fills a gap with any drawing it was
 * told about (a pond for a lesson on vaccines), and a wrong picture is worse
 * than none. Pictures whose words and numbers come from the lesson are not
 * here: they have their own checks.
 */
const ONLY_FOR: Record<string, RegExp> = {
  daynight: /\bday and night\b|\bnight and day\b|\bnight ?time\b|\bsun(rise|set|light)\b|\btime ?zones?\b|\bearth\b.*\b(spin|rotat)|\b(spin|rotat).*\bearth\b/,
  particles: /\bparticles?\b|\bstates? of matter\b|\bmelt|\bboil|\bevaporat|\bcondens|\bdiffusion\b|\bsolids?\b.*\b(liquids?|gas(es)?)\b|\bliquids?\b.*\b(solids?|gas(es)?)\b/,
  circuit: /\bcircuits?\b|\bbulbs?\b|\bwir(es?|ing)\b/,
  wave: /\bamplitude\b|\bfrequency\b|\bwavelength\b|\bsounds?\b|\bpitch\b|\bloud|\b(light|radio|electromagnetic|transverse|longitudinal|parts of|properties of|types of) (a )?waves?\b|\ba wave\b/,
  forces: /\bforces?\b|\bfriction\b|\bgravity\b|\bweights?\b|\bpush|\bpull|\bair resistance\b|\bnewton|\bthrust\b|\bdrag\b|\bparachut/,
  // A pile, a spark and a burst: right for a war, false for a coast wearing away.
  causes: /(?<!\bwhat )\bcauses\b|\bcaused\b|\bwhy (did|was|were)\b|\bled to\b|\breasons? (for|why)\b|\bwars?\b|\brev(olution|olt)s?\b|\brebellion\b|\buprising\b|\bcris[ie]s\b|\bcrash\b|\bcollapse\b|\bfall of\b|\bdisaster\b|\bstrikes?\b|\bfamine\b/,
  search: /\bsearch/,
  bits: /\bbinary\b(?! search)|\bbits?\b|\bbytes?\b/,
  cipher: /\bencrypt|\bcrypto|\bc[iy]phers?\b|\bsecret (codes?|messages?)\b|\benigma\b/,
  loop: /\bloops?\b(?=.*\b(program|cod|python|scratch|javascript|repeat))|\b(program|cod|python|scratch|javascript|repeat).*\bloops?\b|\biterat/,
  percent: /%|\bper ?cent|\bdiscount\b/,
  place: /\bplace value\b|\bhundreds\b|\btens\b|\bdigits?\b/,
  mean: /\bmean\b|\baverages?\b/,
  triangle: /\btriangles?\b.*(\bangles?\b|\b180\b)|(\bangles?\b|\b180\b).*\btriangles?\b/,
  plantcell: /\bplant\b.*\bcells?\b|\bcells?\b.*\bplants?\b|\bchloroplast|\bcell wall\b/,
  volcano: /\bvolcan|\bmagma\b|\blava\b/,
  river: /\brivers?\b.*\b(sources?|mouths?|course|upper|middle|lower|long profile|change|flow|erod|landforms?)/,
  circulation: /\bhearts?\b|\bblood\b|\bcirculatory\b/,
  leaf: /\bphotosynth|\bchloroph|\bleaf\b|\bplants?\b.*\b(food|sunlight|sugar)\b/,
  earth: /\bearth('?s)?\b.*\b(layers?|structure|inside|core|mantle|crust)\b|\b(layers?|structure|inside|core|mantle|crust)\b.*\bearth\b|\bmantle\b|\btectonic\b/,
  atom: /\batom(s|ic)?\b|\belectrons?\b|\bprotons?\b|\bneutrons?\b/,
  moon: /\b(moon|lunar)\b.*\b(phases?|shape|change)|\bphases?\b.*\b(moon|lunar)\b/,
  atmosphere: /\batmospher(e|ic)\b/,
  pond: /\bponds?\b|\bfood (chains?|webs?)\b/,
  computer: /\b(inside|parts of|components of)\b.*\b(computer|pc)\b|\bcpu\b|\bprocessor\b|\bhardware\b|\bmotherboard\b/,
  market: /\bsupply\b|\bdemand\b/,
  story: /\brising action\b|\bplots?\b|\bnarrative\b|\bstory (arc|structure|mountain|writing)\b|\b(structure of|plan|write|writing) (a |your )?(short )?stor(y|ies)\b/,
};

/** A ready-made picture in a lesson about something else. With no request to go by (it is in an attached file), nothing is. */
export function strays(request: string, p: Picture): boolean {
  const about = ONLY_FOR[p.kind === "diagram" ? p.subject : p.kind];
  if (!about || !request.trim()) return false;
  const sure = plainlyAsksFor(request);
  return !(sure?.kind === p.kind && sure.subject === p.subject) && !about.test(request.toLowerCase());
}

/** The kinds of picture a request calls for, most telling first; [] when its words do not say. */
export function wantedKinds(request: string): Picture["kind"][] {
  const sure = plainlyAsksFor(request);
  const q = request.toLowerCase();
  return [...new Set([...(sure ? [sure.kind] : []), ...WANTS.filter(([re]) => re.test(q)).map(([, kind]) => kind)])].slice(0, 2);
}

/** True when the request calls for a kind of picture and the storyboard has none that can be drawn. */
export function missesPicture(request: string, plan: Plan): boolean {
  const wanted = wantedKinds(request);
  return wanted.length > 0 && !plan.scenes.some((s) => s.picture && wanted.includes(s.picture.kind) && validatePicture(s.picture).ok);
}

/**
 * True when the storyboard has no picture, and no graph or working to carry it
 * either: a model would have to write its scenes as code, which is slow and,
 * for most school topics, a poor drawing. One graph among scenes that only
 * describe a drawing does not carry a lesson.
 */
export function lacksPicture(request: string, plan: Plan): boolean {
  if (!request.trim() || plan.scenes.some((s) => s.threeD || (s.picture && validatePicture(s.picture).ok && !badges(s) && !bare(s.picture)))) return false;
  const works = plan.scenes.filter((s) => s.interactive || s.equations.length || s.derivation.length);
  return !works.some((s) => s.interactive || s.derivation.length >= 2) || works.length * 2 < plan.scenes.length;
}

/** Good enough to stand for the whole lesson: it can be drawn, it is about the request, and it is more than two things or a row of badges. */
export function carries(request: string, p: Picture): string | null {
  const v = validatePicture(p);
  if (!v.ok) return v.reason;
  if (strays(request, p)) return `the ${p.subject || p.kind} picture always shows the same thing, and the request is not about that: choose a picture you can fill with this topic`;
  if (badges({ picture: p } as Scene)) return "most of its places have no drawing: choose another kind of picture, or things that can be drawn";
  return bare(p) ? "an arrow between two things explains nothing: show every step, or choose another kind of picture" : null;
}

/** The lesson told by these pictures alone. */
export const onlyPictures = (request: string, plan: Plan, scenes: { title?: string; narration?: string; picture: Picture }[]): Plan =>
  strengthen(request, { ...plan, scenes: scenes.map((s, i) => SceneSpec.parse({ id: i + 1, title: s.title || plan.title, goal: plan.insight || plan.title, narration: s.narration || "", picture: s.picture })) });

/** Nothing in it for a picture, a template or a model to go on: only a title and a wish. */
const hollow = (s: Scene) => !s.picture && !s.interactive && !s.equations.length && !s.derivation.length && !s.objects.length;
/** Badges joined by arrows say the same thing in any order. */
const badges = (s: Scene) => s.picture?.kind === "flow" && s.picture.nodes.filter((x) => x.prop === "token").length * 2 >= s.picture.nodes.length;

/** "Sustained entirely by the Nile": small models reach for a word that turns a true line false. The line is as good without it. */
const measured = (s: string) => s.replace(/(?<!\b(?:not|almost|nearly) )\b(?:entirely|solely|exclusively) (?=[a-z])/g, "");

/** Two things and an arrow: too little to be a lesson. */
const bare = (p: Picture) => p.kind === "flow" && p.nodes.length < 3;

/**
 * What a small model leaves behind, put right without asking it again: the
 * picture the request plainly asks for comes first, a picture that cannot be
 * drawn is not kept as an empty scene, and filler goes once there is something
 * better to look at.
 */
export function strengthen(request: string, plan: Plan): Plan {
  const cleared = plan.scenes.map((s) => (s.picture && strays(request, s.picture) ? { ...s, picture: null } : s));
  // A scene that was only its stray picture goes with it, unless that leaves no lesson.
  const left = cleared.filter((s, i) => s === plan.scenes[i] || !hollow(s));
  let scenes = left.length ? left : cleared;
  const sure = plainlyAsksFor(request);
  const call = (p: Picture | null) => (p ? (validatePicture(p) as { call?: string }).call : undefined);
  if (sure) {
    const same = scenes.find((s) => s.picture?.kind === sure.kind && (sure.kind !== "diagram" || s.picture.subject === sure.subject) && call(s.picture));
    // Its own version of the same picture may carry better numbers; the request's own equation, and wording that is Slate's own, always win.
    const first = same && !sure.equation && sure !== WEB ? same : SceneSpec.parse({ id: 1, title: same?.title || plan.title, goal: same?.goal || plan.insight || plan.title, narration: "", picture: sure });
    scenes = [first, ...scenes.filter((s) => s !== same)];
  }
  const drawn = (s: Scene) => Boolean(s.picture && validatePicture(s.picture).ok);
  if (scenes.some((s) => drawn(s) && !badges(s) && s.picture!.kind !== "flow")) {
    const kept = scenes.filter((s) => !(badges(s) || hollow(s) || (s.picture && !drawn(s) && hollow({ ...s, picture: null }))));
    // Next to a real picture of the topic, one flow is context; more is padding.
    let flows = 0;
    scenes = kept.filter((s) => s.picture?.kind !== "flow" || ++flows <= 1);
  }
  scenes = focus(request, scenes, drawn);
  const own = (p: Picture | null | undefined) => p && drawn({ picture: p } as Scene) ? (p.kind === "numberline" ? walked(p) : p.kind === "flow" ? (call(p) === call(WEB) ? OWN.web : undefined) : OWN[p.kind === "diagram" ? p.subject : p.kind]) : undefined;
  scenes = scenes.map((s) => (own(s.picture)?.title ? { ...s, title: own(s.picture)!.title } : s));
  const insight = sure ? own(scenes[0].picture)?.insight : undefined;
  return { ...plan, insight: insight ?? measured(plan.insight), scenes: scenes.map((s, i) => ({ ...s, id: i + 1 })) };
}

/**
 * When the storyboard has the picture the request calls for, that picture is
 * the lesson: it shows its own working. Up to two more pictures may support
 * it. Small models pad a lesson with the same chart
 * again, a drawing of something else, or a scene that is only a wish, and each
 * of those is one more thing that can be wrong.
 */
function focus(request: string, scenes: Scene[], drawn: (s: Scene) => boolean): Scene[] {
  const wanted = wantedKinds(request);
  const lead = wanted.map((kind) => scenes.find((s) => s.picture?.kind === kind && drawn(s))).find(Boolean);
  if (!lead) return scenes;
  const asked = new Set(words(request).map(stem));
  const kinds = new Set([lead.picture!.kind]);
  const support = scenes.flatMap((s): Scene[] => {
    if (s === lead) return [];
    if (!s.picture) return [];
    const { kind, subject } = s.picture;
    // Beside the picture that was asked for, dates and amounts add something. A comparison or an
    // arrow diagram nobody asked for is where a small model starts to improvise.
    if (!drawn(s) || kinds.has(kind) || !(wanted.includes(kind) || SUPPORT.has(kind)) || (kind === "diagram" && !asked.has(stem(DIAGRAM_WORD[subject] ?? subject)))) return [];
    // These two are already a comparison.
    if (kind === "compare" && (lead.picture!.kind === "search" || lead.picture!.kind === "circuit")) return [];
    kinds.add(kind);
    return [s];
  });
  return [lead, ...support.slice(0, 2)];
}
const SUPPORT = new Set<Picture["kind"]>(["timeline", "chart", "diagram", "balance", "journey", "throw", "fill", "blocks", "tiles", "fraction", "numberline", "mean", "triangle", "forces"]);
const DIAGRAM_WORD: Record<string, string> = { plantcell: "plant", circulation: "blood" };

/** The storyboard with this scene in front, for a picture that was asked for on its own. */
export const withLead = (request: string, plan: Plan, scene: { title?: string; narration?: string; picture: Picture }): Plan =>
  strengthen(request, {
    ...plan,
    scenes: [SceneSpec.parse({ id: 1, title: scene.title || plan.title, goal: plan.insight || plan.title, narration: scene.narration || "", picture: scene.picture }), ...plan.scenes],
  });
