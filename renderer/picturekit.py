"""picturekit: scenes about real things, drawn from numbers.

Each function below is a whole scene: a balance with bags on it, two cars on a
road beside their graph, a tank filling, cubes stacking. The storyboard picks
the picture and its numbers; everything else (the drawing, the motion, every
value on screen) is computed here, so a picture cannot disagree with its maths
and no model writes any code for it.

Objects are Slate's own SVG drawings (`prop`), moved by Manim. Solids are drawn
in true parallel projection with flat, light-dependent faces (`Iso`): they turn
like a 3D render at the cost of a few polygons.

The web app validates the numbers first (lib/pictures.ts); `facts()` returns the
values each picture shows, and tests check the two sides agree.
"""

from __future__ import annotations

import math
import re
from fractions import Fraction

import numpy as np
from manim import (
    DL, DOWN, DR, LEFT, ORIGIN, PI, RIGHT, UL, UP, UR,
    AnimationGroup, Arrow, ArcBetweenPoints, CurvedArrow, Circle, Create, DashedLine, Dot, Ellipse,
    FadeIn, FadeOut, Flash, GrowArrow, LaggedStart, Line, ManimColor, MoveAlongPath, Polygon, Rectangle,
    RoundedRectangle, Square, Text, Transform, Triangle, ValueTracker, VGroup, VMobject, Write,
    interpolate_color, linear, rate_functions, rotate_vector,
)

import motionkit as mk
from motionkit import THEME, accent, heading, pill, plane_axes, pop_in, prop, rise_in, tex

__all__ = ["balance", "journey", "throw", "fill", "blocks", "tiles", "fraction", "flow", "facts"]

SMOOTH = rate_functions.ease_in_out_cubic
WATER = "#2F86B5"


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def _num(v) -> str:
    """2 -> "2", 2.5 -> "2.5", 1.3333 -> "1.33"."""
    v = round(float(v), 2)
    return str(int(v)) if v == int(v) else f"{v:g}"


def _mix(a, b, t: float) -> ManimColor:
    return interpolate_color(ManimColor(a), ManimColor(b), t)


def _on(color) -> str:
    """Type that can be read on a patch of `color`."""
    return "#152C2E" if mk._luma(color) > 0.35 else "#F4F7F5"


def _words(text: str, size: int = 26, color=None) -> Text:
    return Text(str(text), font_size=size, color=color or THEME.ink)


def _parts(text: str) -> list[str]:
    """A long caption as several short ones: cut between sentences, else at a comma, never mid-phrase if it can be helped."""
    chars, lines = 58 if _wide() else 34, 2

    def fits(s: str) -> bool:
        return mk._wrap(s, chars, 99).count("\n") < lines

    def join(bits: list[str]) -> list[str]:
        out: list[str] = []
        for b in bits:
            if out and fits(out[-1] + " " + b):
                out[-1] += " " + b
            else:
                out.append(b)
        return out

    text = " ".join(str(text).split())
    if fits(text):
        return [text]
    out = []
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        if fits(sentence):
            out.append(sentence)
            continue
        for clause in join(re.split(r"(?<=[,;:])\s+", sentence)):
            out += [clause] if fits(clause) else join(clause.split())
    return join(out)


def _say(scene, text: str, hold: float | None = None):
    """A caption, held for as long as it takes to read."""
    for part in _parts(text):
        scene.caption(part)
        _hold(scene, hold if hold is not None else max(1.0, 0.24 * len(part.split())))


def _hold(scene, seconds: float):
    """Hold a still picture. Nothing moves, so one frame is drawn, not one per frame."""
    scene.wait(seconds, frozen_frame=True)


class Digits:
    """Numbers that change every frame. Setting type for each new value costs more
    than the rest of the frame, so each character is set once and then copied."""

    _glyphs: dict = {}

    @classmethod
    def line(cls, text: str, size: int, color, head: bool = True) -> VGroup:
        key = (size, str(color), head)
        glyphs = cls._glyphs.setdefault(key, {})
        style = mk._HEAD if head else {}
        out = VGroup()
        for ch in set(text) - {" "} - set(glyphs):
            glyphs[ch] = Text("0" + ch, font_size=size, color=color, **style)
        zero = (glyphs.get("0") or glyphs.setdefault("0", Text("00", font_size=size, color=color, **style)))[0]
        x = 0.0
        for ch in text:
            if ch == " ":
                x += zero.width * 0.55
                continue
            g = glyphs[ch][1].copy()
            # Every digit gets the same room, so the number does not jitter; "0" gives the baseline.
            room = zero.width if ch.isdigit() else g.width
            base = glyphs[ch][0].get_bottom()[1]
            g.shift([x + (room - g.width) / 2 - g.get_left()[0], -base, 0])
            out.add(g)
            x += room + zero.width * 0.12
        return out


def _grid(plot: "Box", x_max: float, y_lo: float, y_hi: float, y_step: float, x_name: str, y_name: str,
          below: bool = False) -> tuple:
    """Axes filling `plot`, numbered at every tick, named in words."""
    xs = _nice(x_max, 5)
    axes = plane_axes(x_range=(0, x_max, xs), y_range=(y_lo, y_hi, y_step), width=plot.w - 0.85,
                      height=plot.h - (1.15 if below else 0.85), numbers=False, labels=None)
    axes.move_to(plot.center + RIGHT * 0.28 + UP * (0.13 if below else -0.02))
    marks = VGroup()
    k = 0
    while k * xs <= x_max * 1.001:
        marks.add(_words(_num(k * xs), 21, THEME.muted).move_to(axes.c2p(k * xs, y_lo) + DOWN * 0.26))
        k += 1
    v = y_lo + y_step
    while v <= y_hi * 1.0001:
        t = _words(_num(v), 21, THEME.muted)
        marks.add(t.move_to(axes.c2p(0, v) + LEFT * (0.18 + t.width / 2)))
        v += y_step
    named_y = _words(y_name, 20, THEME.muted)
    named_y.move_to(axes.c2p(0, y_hi) + RIGHT * 0.18 + UP * 0.22, aligned_edge=LEFT)
    named_x = _words(x_name, 20, THEME.muted)
    # Above the axis normally; under the numbers where something lands on the axis.
    named_x.move_to(axes.c2p(x_max, y_lo) + (DOWN * 0.56 if below else UP * 0.22), aligned_edge=RIGHT)
    return axes, VGroup(marks, named_y, named_x)


def live(draw) -> VGroup:
    """Something redrawn every frame. Manim's always_redraw copies the new drawing
    point by point into the old one, which cost more than drawing it."""
    group = VGroup(draw())

    def swap(g):
        new = draw()
        keep = {id(m) for m in new.get_family()}
        for old in g.get_family()[1:]:
            if id(old) not in keep:       # Manim still holds last frame's pieces: leave nothing in them to draw
                old.points = np.zeros((0, 3))
                old.submobjects = []
        g.submobjects = [new]

    group.add_updater(swap)
    return group


class Box:
    """A region of the frame to compose in."""

    def __init__(self, x0, y0, x1, y1):
        self.x0, self.y0, self.x1, self.y1 = x0, y0, x1, y1

    @property
    def w(self):
        return self.x1 - self.x0

    @property
    def h(self):
        return self.y1 - self.y0

    @property
    def center(self):
        return np.array([(self.x0 + self.x1) / 2, (self.y0 + self.y1) / 2, 0.0])

    def cut_right(self, part: float):
        x = self.x1 - self.w * part
        return Box(self.x0, self.y0, x - 0.2, self.y1), Box(x + 0.2, self.y0, self.x1, self.y1)

    def cut_bottom(self, part: float):
        y = self.y0 + self.h * part
        return Box(self.x0, y + 0.15, self.x1, self.y1), Box(self.x0, self.y0, self.x1, y - 0.15)

    def fit(self, mob, grow: bool = True):
        s = min(self.w / max(mob.width, 1e-6), self.h / max(mob.height, 1e-6))
        if grow or s < 1:
            mob.scale(s)
        return mob.move_to(self.center)


def _wide() -> bool:
    return mk._frame_w() > mk._frame_h() * 1.2


def _room() -> Box:
    """Everything between the header and the caption."""
    w, h = mk._frame_w(), mk._frame_h()
    return Box(-w / 2 + 0.6, -h / 2 + (1.62 if _wide() else 1.9), w / 2 - 0.6, h / 2 - 1.2)


def _split(part: float = 0.4):
    """(picture, notes): side by side on a wide frame, stacked on a tall one."""
    return _room().cut_right(part) if _wide() else _room().cut_bottom(min(part, 0.36))


# ---------------------------------------------------------------------------
# Solids: a parallel projection that can turn
# ---------------------------------------------------------------------------

class Iso:
    """Projects (x, y, z) from a corner view, z up. `turn` rotates the model;
    faces pointing away are skipped and the rest are shaded by the light."""

    LIGHT = np.array([-0.35, -0.55, 0.76])
    TILT = math.radians(30)

    def __init__(self, center, unit: float, turn: float = math.radians(45), pivot=(0, 0, 0)):
        self.center = np.array(center, dtype=float)
        self.unit = unit
        self.turn = turn
        self.pivot = np.array(pivot, dtype=float)

    def rotate(self, v):
        c, s = math.cos(self.turn), math.sin(self.turn)
        return np.array([c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]])

    def point(self, p):
        x, y, z = self.rotate(np.array(p, dtype=float) - self.pivot)
        # The viewer looks along +y, from above by TILT.
        return self.center + self.unit * np.array([x, y * math.sin(self.TILT) + z * math.cos(self.TILT), 0.0])

    def face(self, points, normal, color, edge: float = 1.2, opacity: float = 1.0):
        n = self.rotate(np.array(normal, dtype=float))
        if -n[1] * math.cos(self.TILT) + n[2] * math.sin(self.TILT) <= 1e-6:
            return None
        light = max(0.0, float(np.dot(n, self.LIGHT)))
        base = ManimColor(color)
        shade = _mix(_mix(base, "#0E1F21", 0.45), _mix(base, "#FFFFFF", 0.10), min(1.0, light / 0.76))
        return Polygon(*[self.point(p) for p in points], stroke_width=edge,
                       stroke_color=_mix(base, "#0E1F21", 0.55)).set_fill(shade, opacity)

    def cuboid(self, x, y, z, w, d, h, color, cells: bool = False, edge: float = 1.2):
        """A box, or (cells) the same box ruled into unit cubes."""
        out = VGroup()
        nx, ny, nz = (int(w), int(d), int(h)) if cells else (1, 1, 1)
        sx, sy, sz = w / nx, d / ny, h / nz

        def rule(normal, corner, u, v, nu, nv):
            for i in range(nu):
                for j in range(nv):
                    o = np.array(corner, float) + np.array(u, float) * i + np.array(v, float) * j
                    f = self.face([o, o + u, o + np.array(u, float) + v, o + v], normal, color, edge)
                    if f is None:
                        return
                    out.add(f)

        for normal, corner in (((-1, 0, 0), (x, y, z)), ((1, 0, 0), (x + w, y, z))):
            rule(normal, corner, np.array((0, sy, 0)), np.array((0, 0, sz)), ny, nz)
        for normal, corner in (((0, -1, 0), (x, y, z)), ((0, 1, 0), (x, y + d, z))):
            rule(normal, corner, np.array((sx, 0, 0)), np.array((0, 0, sz)), nx, nz)
        rule((0, 0, 1), (x, y, z + h), np.array((sx, 0, 0)), np.array((0, sy, 0)), nx, ny)
        return out


# ---------------------------------------------------------------------------
# Balance: ax + b = cx + d
# ---------------------------------------------------------------------------

def _side(a: int, b: int, name: str = "x") -> str:
    parts = []
    if a:
        parts.append(name if a == 1 else f"{a}{name}")
    if b or not a:
        parts.append(str(b))
    return " + ".join(parts)


def balance(scene, a: int, b: int, c: int, d: int, name: str = "x", item: str = "bag", intro: str = ""):
    """Bags of unknown weight and unit weights on a scale. Taking from one side
    tips it; taking the same from both levels it again."""
    room = _room()
    # On a tall frame the pans are narrower and the load is stacked higher.
    plate_w, arm_w, per_row, ones = (5.3, 3.0, 3, 5) if _wide() else (3.7, 1.95, 2, 3)
    k = min(1.08, room.w / (plate_w + 2 * arm_w + 0.3))
    fat = min(1.0, (plate_w - 0.2) / (1.06 * max(1, abs(a - c))))     # n bags side by side must fit one pan
    pivot = np.array([0.0, room.center[1] - (1.45 * k if _wide() else 0.9), 0.0])
    arm = arm_w * k
    tilt = ValueTracker(0.0)

    def end(side: int):
        t = tilt.get_value()                          # positive: the right side is heavier
        return pivot + np.array([side * arm * math.cos(t), -side * arm * math.sin(t), 0.0])

    beam = live(lambda: Line(end(-1), end(1), stroke_width=9, color=mk.THEME.muted))
    base = Triangle(stroke_width=0).set_fill(THEME.muted, 1).scale_to_fit_height(0.75 * k)
    base.move_to(pivot, aligned_edge=UP)
    foot = RoundedRectangle(width=2.0 * k, height=0.14 * k, corner_radius=0.05 * k, stroke_width=0)
    foot.set_fill(THEME.muted, 1).next_to(base, DOWN, buff=-0.02)
    hub = Dot(pivot, radius=0.13 * k, color=accent(0))

    def pan(side: int):
        p = end(side)
        post = Line(p, p + UP * 0.3 * k, stroke_width=7, color=THEME.muted)
        plate = RoundedRectangle(width=plate_w * k, height=0.15 * k, corner_radius=0.07 * k, stroke_width=0)
        return VGroup(post, plate.set_fill(THEME.ink, 1).move_to(p + UP * 0.37 * k))

    pans = VGroup(live(lambda: pan(-1)), live(lambda: pan(1)))

    def top(side: int):
        return end(side) + UP * 0.45 * k

    def ride(mob, side: int, dx: float, dy: float):
        """Stand on a pan and move with it."""
        mob.offset = np.array([dx, dy, 0.0])
        mob.side = side
        mob.move_to(top(side) + mob.offset, aligned_edge=DOWN)
        mob.add_updater(lambda m: m.move_to(top(m.side) + m.offset, aligned_edge=DOWN))
        return mob

    def bag():
        g = prop(item, 1.12 * k * fat, width=1.06 * k * fat)
        g.add(tex(name).scale(1.0 * k * fat).set_color("#F4F7F5")
              .move_to(g.get_center() + DOWN * 0.13 * k))
        return g

    def weight():
        s = RoundedRectangle(width=0.36 * k, height=0.36 * k, corner_radius=0.07 * k, stroke_width=0)
        return VGroup(s.set_fill(accent(0), 1), Text("1", font_size=17 * k, color=_on(accent(0)), **mk._HEAD).move_to(s))

    def load(side: int, bags: int, units: int):
        cols = min(bags, per_row)
        ucols = min(ones, units)
        bw, uw, gap = 1.0 * k * fat, 0.41 * k, 0.18 * k if bags and units else 0.0
        width = cols * bw + gap + ucols * uw
        x = -width / 2
        out_b = [ride(bag(), side, x + bw * (i % per_row + 0.5), 1.14 * k * fat * (i // per_row)) for i in range(bags)]
        x += cols * bw + gap
        out_u = [ride(weight(), side, x + uw * (i % ucols + 0.5), uw * (i // ucols)) for i in range(units)]
        return out_b, out_u

    L_bags, L_units = load(-1, a, b)
    R_bags, R_units = load(1, c, d)

    high = np.array([0.0, room.y1 - 0.35, 0.0]) if _wide() else np.array([0.0, room.y1 - 1.2, 0.0])

    def line(a_, b_, c_, d_):
        e = tex(_side(a_, b_, name), "=", _side(c_, d_, name)).scale(1.35 * max(k, 0.8))
        for part in e:
            part.set_color(THEME.ink)
        return e.move_to(high)

    eq = line(a, b, c, d)
    scene.play(FadeIn(VGroup(base, foot, hub)), Create(beam), FadeIn(pans), run_time=0.9)
    scene.play(LaggedStart(*[FadeIn(m, shift=DOWN * 0.3) for m in (*L_bags, *L_units, *R_bags, *R_units)],
                           lag_ratio=0.06), run_time=1.8)
    scene.play(Write(eq), run_time=0.8)
    _say(scene, intro or f"Every bag weighs the same. How heavy is one bag, {name}?")

    note = None

    def take(left, right, what: str, new, first: bool):
        """Lift `left` off, watch it tip, then lift `right` off."""
        nonlocal eq, note
        chip = pill("− " + what + " from both sides", color=accent(1), font_size=24).next_to(eq, DOWN, buff=0.3)
        scene.play(FadeIn(chip), *([FadeOut(note)] if note else []), run_time=0.4)
        note = chip
        for m in left:
            m.clear_updaters()
        scene.play(*[FadeOut(m, shift=UP * 0.8) for m in left], tilt.animate.set_value(0.11), run_time=0.9,
                   rate_func=rate_functions.ease_out_cubic)
        if first:
            _say(scene, "Take from one side only and it tips.", 0.9)
        for m in right:
            m.clear_updaters()
        scene.play(*[FadeOut(m, shift=UP * 0.8) for m in right], tilt.animate.set_value(0.0), run_time=0.9,
                   rate_func=rate_functions.ease_in_out_sine)
        nxt = line(*new)
        scene.play(Transform(eq, nxt), run_time=0.7)
        if first:
            _say(scene, "Take the same from the other side: level again.", 0.9)

    first = True
    m = min(b, d)
    if m:
        take(L_units[b - m:], R_units[d - m:], _num(m), (a, 0 if b == m else b - m, c, d - m), first)
        L_units, R_units, b, d, first = L_units[:b - m], R_units[:d - m], b - m, d - m, False
    m = min(a, c)
    if m:
        take(L_bags[a - m:], R_bags[c - m:], _side(m, 0, name), (a - m, b, c - m, d), first)
        L_bags, R_bags, a, c = L_bags[:a - m], R_bags[:c - m], a - m, c - m

    # n bags on one side now balance `total` units on the other.
    bag_side = -1 if a else 1
    bags, units = (L_bags, R_units) if a else (R_bags, L_units)
    n, total = len(bags), len(units)
    each = total // n
    if n > 1:
        # Share the weights into one stack per bag.
        gap = min((plate_w - 0.2) * k / n, 1.5 * k)
        cols = 1 if each <= 4 else 2 if each <= 8 else 3
        cols = max(1, min(cols, int(gap / (0.4 * k))))
        for i, g in enumerate(bags):
            g.offset_to = np.array([(i - (n - 1) / 2) * gap, 0.0, 0.0])
        for i, u in enumerate(units):
            stack, r = divmod(i, each)
            u.offset_to = np.array([(stack - (n - 1) / 2) * gap + 0.39 * k * (r % cols - (cols - 1) / 2),
                                    0.41 * k * (r // cols), 0.0])
        chip = pill(f"÷ {n} on both sides", color=accent(1), font_size=24).next_to(eq, DOWN, buff=0.3)
        movers = [*bags, *units]
        starts = [m_.offset.copy() for m_ in movers]
        t = ValueTracker(0.0)

        def glide(i):
            def go(m_):
                m_.offset = starts[i] + (m_.offset_to - starts[i]) * t.get_value()
            return go

        # The gliding updater runs before the one that seats the piece on its pan.
        for i, m_ in enumerate(movers):
            m_.add_updater(glide(i), index=0)
        scene.play(t.animate.set_value(1.0), FadeIn(chip), *([FadeOut(note)] if note else []), run_time=1.3,
                   rate_func=SMOOTH)
        note = chip
        _say(scene, f"Share it out: {n} bags, {n} equal piles.")
        spare = [*bags[1:], *units[each:]]
        for m_ in movers:
            m_.clear_updaters()
        scene.play(*[FadeOut(m_, shift=UP * 0.6) for m_ in spare], run_time=0.8)
        rest = VGroup(*units[:each])
        scene.play(bags[0].animate.move_to(top(bag_side), aligned_edge=DOWN),
                   rest.animate.move_to(top(-bag_side), aligned_edge=DOWN), run_time=0.7, rate_func=SMOOTH)
        scene.play(Transform(eq, line(1, 0, 0, each) if bag_side < 0 else line(0, each, 1, 0)), run_time=0.7)
    answer = tex(f"{name} = {each}").scale(1.5 * max(k, 0.8)).set_color(accent(0)).move_to(high)
    scene.play(Transform(eq, answer), *([FadeOut(note)] if note else []), run_time=0.7)
    scene.play(Flash(bags[0].get_center(), color=accent(0), line_length=0.25 * k, flash_radius=0.8 * k), run_time=0.7)
    return each


# ---------------------------------------------------------------------------
# Journey: distance, time and speed on a road and on a graph
# ---------------------------------------------------------------------------

# A line on the graph wears the colour of the thing it belongs to.
COATS = {"car": 2, "bus": 0, "train": 1, "bike": 2, "plane": 1, "rocket": 2, "boat": 2, "runner": 0, "cart": 1, "person": 1}


def _tones(names):
    picked: list[int] = []
    for name in names:
        first = COATS.get(name, 1)
        picked.append(next((i for i in (first, 1, 0, 2, 3) if i not in picked), first))
    return [accent(i) for i in picked]


def _where(m: dict, t: float) -> float:
    return m["start"] + m["speed"] * max(0.0, t - m.get("delay", 0.0))


def _meeting(movers, duration: float) -> float | None:
    if len(movers) < 2:
        return None
    p, q = movers[:2]
    if abs(p["speed"] - q["speed"]) < 1e-9:
        return None
    # Both moving: p0 + vp(t - dp) = q0 + vq(t - dq).
    t = ((q["start"] - q["speed"] * q.get("delay", 0)) - (p["start"] - p["speed"] * p.get("delay", 0))) / (p["speed"] - q["speed"])
    late = max(p.get("delay", 0), q.get("delay", 0))
    if t < late:   # one may drive past the other while it is still parked
        for go, still in ((p, q), (q, p)):
            if go["speed"]:
                s = go.get("delay", 0) + (still["start"] - go["start"]) / go["speed"]
                if go.get("delay", 0) < s <= still.get("delay", 0):
                    return s if s <= duration else None
        return None
    return t if 0 < t <= duration else None


def _nice(span: float, ticks: int = 5) -> float:
    raw = max(span, 1e-9) / ticks
    mag = 10 ** math.floor(math.log10(raw))
    return next(s * mag for s in (1, 2, 2.5, 5, 10) if s * mag >= raw * 0.999)


def journey(scene, movers, duration: float, unit: str = "km", time_unit: str = "h", intro: str = ""):
    """Things on a road, and the same trip as a graph, drawn by one clock."""
    room = _room()
    tones = _tones([m.get("prop") or "car" for m in movers])
    together = _meeting(movers, duration)
    if together is not None:
        duration = max(duration, together * 1.2)     # go on a little, so the lines are seen to cross
    ends = [_where(m, t) for m in movers for t in (0, duration)]
    step = _nice(max(ends) - min(0, min(ends)))
    lo = math.floor(min(0, min(ends)) / step) * step
    hi = math.ceil(max(ends) / step - 1e-9) * step
    clock = ValueTracker(0.0)

    # The road, across the top.
    lanes = len(movers)
    lane = 0.72 if _wide() else 0.8
    x0, x1 = room.x0 + 0.75, room.x1 - 0.75
    road_y = room.y1 - 0.5 - lane * lanes / 2

    def at(v):
        return x0 + (x1 - x0) * (v - lo) / (hi - lo)

    road = Rectangle(width=room.w, height=lane * lanes + 0.1, stroke_width=0)
    road.set_fill(_mix(THEME.background, THEME.ink, 0.14), 1).move_to([room.center[0], road_y, 0])
    marks = VGroup(*[DashedLine([room.x0 + 0.1, road_y + lane * (i - lanes / 2), 0],
                                [room.x1 - 0.1, road_y + lane * (i - lanes / 2), 0],
                                dash_length=0.22, stroke_width=2, color=THEME.muted) for i in range(1, lanes)])
    posts = VGroup()
    v = lo
    while v <= hi + 1e-9:
        tick = Line([at(v), road.get_bottom()[1], 0], [at(v), road.get_bottom()[1] - 0.12, 0], stroke_width=2,
                    color=THEME.muted)
        posts.add(VGroup(tick, _words(_num(v), 19, THEME.muted).next_to(tick, DOWN, buff=0.06)))
        v += step
    posts[-1][1].become(_words(_num(hi) + " " + unit, 19, THEME.muted).next_to(posts[-1][0], DOWN, buff=0.06))

    cars = []
    for i, m in enumerate(movers):
        g = prop(m.get("prop") or "car", lane * 0.86, width=1.3)
        if m["speed"] < 0:
            g.flip()
        y = road_y + lane * (lanes / 2 - i - 0.5)
        g.y = y
        g.add_updater(lambda k, m=m: k.move_to([at(_where(m, clock.get_value())), k.y, 0]))
        cars.append(g)

    # The graph, underneath, and the numbers beside it.
    below = Box(room.x0, room.y0, room.x1, posts.get_bottom()[1] - 0.25)
    plot, notes = below.cut_right(0.36) if _wide() else below.cut_bottom(0.36)
    axes, words = _grid(plot, duration, lo, hi, step, f"time ({time_unit})", f"distance ({unit})")

    def path(m, t):
        pts = [axes.c2p(0, m["start"])]
        dly = m.get("delay", 0.0)
        if 0 < dly < t:
            pts.append(axes.c2p(dly, m["start"]))
        pts.append(axes.c2p(max(t, 1e-3), _where(m, t)))
        line = VMobject(stroke_width=6)
        line.set_points_as_corners(pts)
        return line

    traces = VGroup(*[live(lambda m=m, i=i: path(m, clock.get_value()).set_stroke(tones[i]))
                      for i, m in enumerate(movers)])
    tips = VGroup(*[live(lambda m=m, i=i: Dot(axes.c2p(clock.get_value(), _where(m, clock.get_value())),
                                                       radius=0.09, color=tones[i])) for i, m in enumerate(movers)])

    rows = VGroup()
    for i, m in enumerate(movers):
        rows.add(VGroup(Dot(radius=0.1, color=tones[i]),
                        _words(f"{m['name']}: {_num(abs(m['speed']))} {unit}/{time_unit}", 25)).arrange(RIGHT, buff=0.18))
    if _wide():
        rows.arrange(DOWN, aligned_edge=LEFT, buff=0.22)
    else:
        rows.arrange(RIGHT, buff=0.6)       # side by side, to leave height for the answer
    notes.fit(rows, grow=False)
    rows.move_to([notes.center[0], notes.y1 - rows.height / 2 - 0.1, 0])

    scene.play(FadeIn(road), FadeIn(marks), FadeIn(posts), *[FadeIn(g, shift=RIGHT * 0.3) for g in cars], run_time=0.9)
    scene.play(Create(axes), FadeIn(words), FadeIn(rows, shift=UP * 0.1), run_time=1.0)
    _say(scene, intro or "The road shows where. The graph shows when.")
    scene.add(traces, tips)
    meet = _meeting(movers, duration)
    speed = 5.5 / duration
    if meet is not None:
        scene.play(clock.animate.set_value(meet), run_time=max(1.2, meet * speed), rate_func=linear)
        spot = axes.c2p(meet, _where(movers[0], meet))
        ring = Circle(radius=0.22, color=accent(0), stroke_width=6).move_to(spot)
        guide = VGroup(DashedLine(spot, axes.c2p(meet, lo), stroke_width=2, color=accent(0)),
                       DashedLine(spot, axes.c2p(0, _where(movers[0], meet)), stroke_width=2, color=accent(0)))
        found = VGroup(heading("They meet", 32, accent(0)),
                       _words(f"after {_num(meet)} {time_unit}, at {_num(_where(movers[0], meet))} {unit}", 26))
        found.arrange(DOWN, buff=0.15)
        room_left = Box(notes.x0, notes.y0, notes.x1, rows.get_bottom()[1] - 0.2)
        room_left.fit(found, grow=False)
        scene.play(Create(ring), Create(guide), FadeIn(found, shift=UP * 0.15), run_time=0.8)
        _say(scene, "Same place on the road, same point on the graph.")
        if duration > meet * 1.02:
            scene.play(clock.animate.set_value(duration), run_time=max(0.8, (duration - meet) * speed), rate_func=linear)
    else:
        scene.play(clock.animate.set_value(duration), run_time=5.5, rate_func=linear)
        m = max(movers, key=lambda q: abs(q["speed"]))
        i = movers.index(m)
        t0 = m.get("delay", 0.0)
        a_, c_ = axes.c2p(t0, m["start"]), axes.c2p(duration, _where(m, duration))
        corner = np.array([c_[0], a_[1], 0.0])
        run = DashedLine(a_, corner, stroke_width=3, color=accent(0))
        rise = DashedLine(corner, c_, stroke_width=3, color=accent(0))
        dist, took = abs(_where(m, duration) - m["start"]), duration - t0
        sums = tex(r"\text{speed} = \frac{" + _num(dist) + "}{" + _num(took) + "} = " + _num(abs(m["speed"])))
        room_left = Box(notes.x0, notes.y0, notes.x1, rows.get_bottom()[1] - 0.2)
        room_left.fit(sums, grow=False)
        scene.play(Create(run), Create(rise), Write(sums), run_time=1.0)
        _say(scene, "Steeper line, faster trip: the slope is the speed." if lanes > 1 else "How steep the line is tells you the speed.")
    for g in cars:
        g.clear_updaters()
    return meet


# ---------------------------------------------------------------------------
# Throw: h = h0 + vt - gt^2/2
# ---------------------------------------------------------------------------

def _flight(height: float, speed: float, gravity: float):
    top = max(0.0, speed / gravity)
    land = (speed + math.sqrt(speed * speed + 2 * gravity * height)) / gravity
    peak = height + speed * speed / (2 * gravity) if speed > 0 else height
    return top, peak, land


def throw(scene, height: float, speed: float, gravity: float = 10.0, item: str = "ball", unit: str = "m", intro: str = ""):
    """Something thrown up: the height at every moment, the top, the landing."""
    top, peak, land = _flight(height, speed, gravity)
    stage, notes = _split(0.34)
    ys = _nice(peak, 4)
    ceiling = math.ceil(peak * 1.12 / ys) * ys
    axes, words = _grid(stage, land * 1.06, 0, ceiling, ys, "time (s)", f"height ({unit})", below=True)
    ylab = words[1]
    grass = Rectangle(width=axes.c2p(land * 1.06, 0)[0] - axes.c2p(0, 0)[0], height=0.1, stroke_width=0)
    grass.set_fill(accent(3), 1).move_to(axes.c2p(0, 0), aligned_edge=UL)
    f = lambda t: height + speed * t - gravity * t * t / 2
    clock = ValueTracker(0.0)
    size = 0.55
    thing = prop(item, size)
    thing.add_updater(lambda m: m.move_to(axes.c2p(clock.get_value(), f(clock.get_value()))))
    tower = VGroup()
    if height > 0:
        w = 0.5
        tower = Rectangle(width=w, height=max(0.05, axes.c2p(0, height)[1] - axes.c2p(0, 0)[1] - size / 2), stroke_width=0)
        tower.set_fill(_mix(THEME.background, THEME.ink, 0.3), 1).move_to(axes.c2p(0, 0), aligned_edge=DOWN)

    def push():
        v = speed - gravity * clock.get_value()
        p = axes.c2p(clock.get_value(), f(clock.get_value()))
        length = 1.15 * v / max(abs(speed), abs(speed - gravity * land))
        if abs(length) < 0.12 or clock.get_value() > land * 0.97:
            return VGroup()
        a = p + RIGHT * 0.42
        return Arrow(a, a + UP * length, buff=0, stroke_width=6, color=accent(2), max_tip_length_to_length_ratio=0.35)

    arrow = live(push)

    names = VGroup(*[_words(t, 26, THEME.muted).move_to([notes.x0 + 0.1, notes.y1 - 0.4 - 0.66 * i, 0], aligned_edge=LEFT)
                     for i, t in enumerate(("time", "height", "speed"))])

    def readout():
        t = clock.get_value()
        rows = VGroup()
        for lab, val, tone in zip(names, (f"{t:.1f} s", f"{max(0, f(t)):.1f} {unit}", f"{abs(speed - gravity * t):.1f} {unit}/s"),
                                  (THEME.ink, accent(1), accent(2))):
            r = Digits.line(val, 36, tone)
            rows.add(r.shift([notes.x0 + 1.55, lab.get_y() - 0.13, 0]))
        return rows

    panel = live(readout)
    scene.play(Create(axes), FadeIn(grass), FadeIn(words), FadeIn(tower), run_time=1.0)
    scene.play(FadeIn(thing, scale=0.5), FadeIn(names), FadeIn(panel), run_time=0.6)
    if speed > 0:
        scene.add(arrow)
    _say(scene, intro or "Gravity takes the same bite out of the speed every second.")
    scene.add(arrow)

    # A print left behind at equal times: close together near the top, far apart lower down.
    beats = [land * i / 12 for i in range(13)]
    prints = [Dot(axes.c2p(t, f(t)), radius=0.06, color=accent(0)) for t in beats]
    ghosts = live(lambda: VGroup(*[d for d, t in zip(prints, beats) if t <= clock.get_value() + 1e-6]))
    scene.add(ghosts, thing)

    def go(to: float, pace: float):
        scene.play(clock.animate.set_value(to), run_time=max(0.4, (to - clock.get_value()) * pace), rate_func=linear)

    pace = 5.0 / land
    rows_floor = notes.y1 - 0.4 - 0.66 * 2 - 0.4
    if speed > 0:
        go(top, pace)
        mark = DashedLine(axes.c2p(0, peak), axes.c2p(top, peak), stroke_width=2, color=accent(1))
        lab = pill(f"top: {_num(peak)} {unit} at {_num(top)} s", color=accent(1), font_size=22)
        lab.next_to(axes.c2p(top, peak), UP, buff=0.3)
        if lab.get_left()[0] < ylab.get_right()[0] + 0.15:
            lab.set_x(ylab.get_right()[0] + 0.15 + lab.width / 2)
        scene.play(Create(mark), FadeIn(lab, shift=UP * 0.1), run_time=0.6)
        _say(scene, "At the very top the speed is zero.")
    go(land, pace)
    curve = mk.plot_in(axes, f, (0, land), color=accent(0), stroke_width=4)
    eq = tex("h = " + (_num(height) + " + " if height else "") + (_num(speed) + "t" if speed else "") + " - " + _num(gravity / 2) + "t^2")
    hit = _words(f"lands at {_num(land)} s", 26)
    group = VGroup(eq, hit).arrange(DOWN, buff=0.3)
    Box(notes.x0, notes.y0, notes.x1, rows_floor).fit(group, grow=False)
    scene.play(Create(curve), Write(eq), run_time=1.1)
    scene.play(FadeIn(hit, shift=UP * 0.1), run_time=0.4)
    _say(scene, "Up and down in one curve: a parabola.")
    thing.clear_updaters()
    return top, peak, land


# ---------------------------------------------------------------------------
# Fill: a rate, a tank and a straight line
# ---------------------------------------------------------------------------

def _filling(capacity: float, start: float, rate_in: float, rate_out: float) -> float:
    net = rate_in - rate_out
    return (capacity - start) / net if net > 0 else start / -net


def fill(scene, capacity: float, start: float, rate_in: float, rate_out: float = 0.0, unit: str = "litres",
         time_unit: str = "min", intro: str = ""):
    """Water in, water out, and the graph the level draws."""
    net = rate_in - rate_out
    total = _filling(capacity, start, rate_in, rate_out)
    clock = ValueTracker(0.0)
    vol = lambda: start + net * clock.get_value()
    stage, side = _split(0.56) if _wide() else _room().cut_bottom(0.45)

    w = min(3.0, stage.w * 0.55)
    h = min(stage.h - (2.35 if rate_out else 2.0), 3.3)
    flat = 0.27
    foot = np.array([stage.center[0] + 0.2, stage.y0 + (0.45 if rate_out else 0.1) + w * flat / 2, 0.0])
    level = lambda v: foot + UP * h * v / capacity
    glass = _mix(THEME.background, THEME.ink, 0.55)

    def oval(p, color, op=1.0):
        return Ellipse(width=w, height=w * flat, stroke_width=0).set_fill(color, op).move_to(p)

    def water():
        v = max(0.0, vol())
        top_ = level(v)
        shade = _mix(WATER, "#0E1F21", 0.22)
        body = VGroup()
        if v > 0:
            # One outline round the side and the front of the base, and a darker slice of it on the right.
            def slab(a0, color):
                arc = [foot + np.array([w / 2 * math.cos(q), w * flat / 2 * math.sin(q), 0]) for q in np.linspace(a0, 2 * PI, 24)]
                top_arc = [q + (top_ - foot) for q in reversed(arc)]
                return Polygon(*arc, *top_arc, stroke_width=0).set_fill(color, 1)

            body.add(slab(PI, WATER), slab(PI * 1.72, shade))
        body.add(oval(top_, "#7CCBEA"))
        return body

    ring = [np.array([w / 2 * math.cos(q), w * flat / 2 * math.sin(q), 0]) for q in np.linspace(0, 2 * PI, 49)]
    back = Polygon(*[foot + UP * h + q for q in ring[:25]], *[foot + q for q in ring[24:]], stroke_width=0).set_fill(glass, 0.2)
    rim = Ellipse(width=w, height=w * flat, stroke_width=4, color=glass).move_to(foot + UP * h)
    walls = VGroup(Line(foot + LEFT * w / 2, foot + LEFT * w / 2 + UP * h, stroke_width=4, color=glass),
                   Line(foot + RIGHT * w / 2, foot + RIGHT * w / 2 + UP * h, stroke_width=4, color=glass))
    ticks = VGroup()
    for q in (0.25, 0.5, 0.75, 1.0):
        p = foot + LEFT * w / 2 + UP * h * q
        ticks.add(VGroup(Line(p, p + LEFT * 0.14, stroke_width=3, color=THEME.muted),
                         _words(_num(capacity * q), 18, THEME.muted).next_to(p + LEFT * 0.14, LEFT, buff=0.08)))
    tap = prop("tap", 0.95)
    tap.move_to(foot + UP * (h + 0.75) + LEFT * 0.3)
    mouth = np.array([tap.get_right()[0] - 0.13, tap.get_bottom()[1], 0.0])

    def pour():
        running = 0.0 < clock.get_value() < total * 0.999
        if not running or not rate_in:
            return VGroup()
        end = level(max(vol(), 0))
        return Rectangle(width=0.16, height=max(mouth[1] - end[1], 0.01), stroke_width=0).set_fill("#7CCBEA", 1).move_to((mouth + [mouth[0], end[1], 0]) / 2)

    leak_at = foot + RIGHT * w / 2 + UP * 0.12

    def leak():
        if not rate_out or not 0.0 < clock.get_value() < total * 0.999:
            return VGroup()
        s = VMobject(stroke_width=9, color="#7CCBEA")
        s.set_points_as_corners([leak_at + np.array([0.6 * q, -0.75 * q * q, 0]) for q in np.linspace(0, 1, 8)])
        return s

    spout = Rectangle(width=0.22, height=0.18, stroke_width=0).set_fill(THEME.muted, 1).move_to(leak_at) if rate_out else VGroup()
    stream, drip, pool = live(pour), live(leak), live(water)

    # The graph.
    plot, notes = side.cut_bottom(0.34)
    axes, words = _grid(plot, total, 0, capacity, _nice(capacity, 4), f"time ({time_unit})", unit)
    trace = live(lambda: Line(axes.c2p(0, start), axes.c2p(max(clock.get_value(), 1e-3), vol()), stroke_width=6, color=accent(0)))
    tip = live(lambda: Dot(axes.c2p(clock.get_value(), vol()), radius=0.09, color=accent(0)))
    blue = "#7CCBEA" if not THEME.light else WATER
    amount = _words(unit, 26, blue)
    widest = Digits.line("0" * len(f"{capacity:.0f}"), 40, blue).width
    seat = notes.center[0] - (amount.width + widest + 0.15) / 2
    amount.move_to([seat + widest + 0.15, notes.y1 - 0.25, 0], aligned_edge=LEFT)
    count = live(lambda: Digits.line(f"{vol():.0f}".rjust(len(f"{capacity:.0f}")), 40, blue).move_to(
        [seat + widest, amount.get_y() + 0.03, 0], aligned_edge=RIGHT))

    scene.play(FadeIn(back), FadeIn(pool), Create(walls), Create(rim), FadeIn(ticks), *([FadeIn(tap)] if rate_in else []),
               FadeIn(spout), run_time=1.0)
    scene.play(Create(axes), FadeIn(words), FadeIn(count), FadeIn(amount), run_time=0.8)
    rates = (f"{_num(rate_in)} in" if rate_in else "") + (" and " if rate_in and rate_out else "") + (f"{_num(rate_out)} out" if rate_out else "")
    _say(scene, intro or f"{rates} every {'minute' if time_unit == 'min' else time_unit}. When is it {'full' if net > 0 else 'empty'}?")
    scene.remove(rim)
    scene.add(stream, rim, drip, trace, tip)
    first = min(1.0, total)
    scene.play(clock.animate.set_value(first), run_time=1.4, rate_func=linear)
    sign = "+" if net > 0 else "−"
    step = pill(f"{sign}{_num(abs(net))} every {time_unit}", color=accent(1), font_size=22).move_to([notes.center[0], notes.y1 - 0.9, 0])
    scene.play(FadeIn(step), run_time=0.4)
    scene.play(clock.animate.set_value(total), run_time=4.5, rate_func=linear)
    sums = tex(r"\frac{" + (f"{_num(capacity)} - {_num(start)}" if net > 0 and start else _num(capacity if net > 0 else start))
               + "}{" + (f"{_num(rate_in)} - {_num(rate_out)}" if net > 0 and rate_in and rate_out
                         else f"{_num(rate_out)} - {_num(rate_in)}" if rate_in and rate_out else _num(abs(net))) + "} = "
               + _num(total) + r"\text{ " + time_unit + "}")
    where = Box(notes.x0, notes.y0, notes.x1, notes.y1 - 0.6)
    where.fit(sums, grow=False)
    scene.play(FadeOut(step), Write(sums), run_time=0.9)
    _say(scene, "A steady rate always draws a straight line.")
    return total


# ---------------------------------------------------------------------------
# Blocks: volume, one layer at a time
# ---------------------------------------------------------------------------

def blocks(scene, l: int, w: int, h: int, unit: str = "cm", intro: str = ""):
    """l x w x h unit cubes: a row, then a layer of rows, then layers."""
    stage, notes = _split(0.36)
    spread = (l + w) * math.cos(math.radians(45))
    tall = spread * math.sin(Iso.TILT) + h * math.cos(Iso.TILT)
    size = min((stage.w - 1.0) / max(spread, math.hypot(l, w)), (stage.h - 0.7) / tall)
    turn = ValueTracker(math.radians(45))
    centre = stage.center

    def view():
        return Iso(centre, size, turn.get_value(), pivot=(l / 2, w / 2, h / 2))

    iso = view()
    tone = accent(0)

    def cube(i, j, k):
        return iso.cuboid(i, j, k, 1, 1, 1, tone)

    # Far cubes first, so near ones cover them. Depth grows with rotated y.
    def depth(i, j):
        return -iso.rotate(np.array([i + 0.5, j + 0.5, 0.0]))[1]

    front = max(range(w), key=lambda j: depth(0, j))
    order_rows = sorted(range(w), key=lambda j: depth(0, j))
    cells = {k: sorted(((i, j) for i in range(l) for j in range(w)), key=lambda c: depth(*c)) for k in range(h)}

    counter = {"now": None}

    def tally(top_line: str, value: str):
        new = VGroup(_words(top_line, 26, THEME.muted), heading(value, 54, accent(0))).arrange(DOWN, buff=0.15)
        notes.fit(new, grow=False)
        new.move_to([notes.center[0], notes.y1 - (1.0 if _wide() else 0.7), 0])
        old, counter["now"] = counter["now"], new
        return [FadeIn(new, shift=UP * 0.1), *([FadeOut(old, shift=UP * 0.1)] if old else [])]

    row = [cube(i, front, 0) for i, j in cells[0] if j == front]
    scene.play(LaggedStart(*[FadeIn(c, shift=DOWN * 0.4) for c in row], lag_ratio=0.25), *tally("one row", str(l)), run_time=1.2)
    _say(scene, intro or f"Start with one row of {l} cubes.")
    if w > 1:
        # Rows behind the first must be drawn before it.
        rows = [VGroup(*[cube(i, j, 0) for i, jj in cells[0] if jj == j]) for j in order_rows if j != front]
        for r in rows:
            scene.bring_to_back(r)
        scene.remove(*rows)
        layer = VGroup(*rows)
        full = [FadeIn(r, shift=DOWN * 0.3) for r in rows]
        scene.add(layer)
        scene.bring_to_back(layer)
        scene.play(LaggedStart(*full, lag_ratio=0.3), *tally(f"one layer: {l} × {w}", str(l * w)), run_time=1.3)
        # Settle to one clean, correctly ordered layer.
    everything = VGroup(*[cube(i, j, 0) for i, j in cells[0]])
    scene.remove(*row, *([layer] if w > 1 else []))
    scene.add(everything)
    if w > 1:
        _say(scene, f"{w} rows make a layer: {l * w} cubes.")
    tower = [everything]
    for k in range(1, h):
        lay = VGroup(*[cube(i, j, k) for i, j in cells[k]])
        tower.append(lay)
        scene.play(FadeIn(lay, shift=DOWN * 0.6), *tally(f"{k + 1} layers of {l * w}", str(l * w * (k + 1))),
                   run_time=0.75 if h <= 4 else 0.5)
    if h > 1:
        _say(scene, f"{h} layers of {l * w}.")

    solid = live(lambda: view().cuboid(0, 0, 0, l, w, h, tone, cells=True))
    scene.remove(*tower)
    scene.add(solid)
    eq = tex(r"V = " + f"{l} \\times {w} \\times {h}").scale(1.1)
    res = heading(f"{l * w * h} {unit}³", 50, accent(0))
    both = VGroup(eq, res).arrange(DOWN, buff=0.35)
    Box(notes.x0, notes.y0, notes.x1, notes.y1).fit(both, grow=False)
    scene.play(turn.animate.set_value(math.radians(45 + 90)), FadeOut(counter["now"]), FadeIn(both, shift=UP * 0.15),
               run_time=2.6, rate_func=SMOOTH)
    _say(scene, "Volume counts the cubes: length × width × height.")
    solid.clear_updaters()
    return l * w * h


# ---------------------------------------------------------------------------
# Tiles: (x + a)(x + b)
# ---------------------------------------------------------------------------

def tiles(scene, a: int, b: int, name: str = "x", intro: str = ""):
    """A rectangle x + a tall and x + b wide, cut where the x ends."""
    stage, notes = _split(0.42)
    ratio = 0.17                                     # a unit, as a fraction of x
    side = min((stage.w - 1.1) / (1 + b * ratio), (stage.h - 1.1) / (1 + a * ratio))
    u = side * ratio
    W, H = side + b * u, side + a * u
    o = stage.center + np.array([-W / 2 + 0.25, H / 2 - 0.2, 0.0])   # top-left corner

    def rect(x, y, w_, h_, color):
        return Rectangle(width=w_, height=h_, stroke_width=2.5, stroke_color=THEME.background).set_fill(color, 1).move_to(
            o + np.array([x + w_ / 2, -y - h_ / 2, 0.0]))

    square = VGroup(rect(0, 0, side, side, accent(0)))
    right = VGroup(*[rect(side + i * u, 0, u, side, accent(1)) for i in range(b)])
    under = VGroup(*[rect(0, side + i * u, side, u, accent(2)) for i in range(a)])
    units = VGroup(*[rect(side + i * u, side + j * u, u, u, accent(3)) for j in range(a) for i in range(b)])

    def name_of(group, latex):
        t = tex(latex).set_color(_on(group[0].get_fill_color()))
        t.scale(min(1.2, group.width * 0.7 / t.width, max(0.55, group.height * 0.6 / t.height)))
        return t.move_to(group)

    marks = VGroup(
        tex(name).move_to(o + np.array([side / 2, 0.32, 0])), tex(str(b)).move_to(o + np.array([side + b * u / 2, 0.32, 0])),
        tex(name).move_to(o + np.array([-0.32, -side / 2, 0])), tex(str(a)).move_to(o + np.array([-0.32, -side - a * u / 2, 0])),
    )
    squared = a == b
    q = f"({name}+{a})^2" if squared else f"({name}+{a})({name}+{b})"
    x2, bx, ax = f"{name}^2", (f"{b}{name}" if b > 1 else name), (f"{a}{name}" if a > 1 else name)
    sums = VGroup(
        tex(q).scale(1.15),
        tex("=", x2, "+", bx, "+", ax, "+", str(a * b)),
        tex("=", x2, "+", f"{a + b}{name}", "+", str(a * b)),
    ).arrange(DOWN, buff=0.5, aligned_edge=LEFT)
    for m, tone in ((sums[1][1], 0), (sums[1][3], 1), (sums[1][5], 2), (sums[1][7], 3), (sums[2][1], 0), (sums[2][5], 3)):
        m.set_color(accent(tone))
    notes.fit(sums, grow=False)

    scene.play(Write(sums[0]), run_time=0.8)
    scene.play(FadeIn(marks), Create(Rectangle(width=W, height=H, stroke_width=3, color=THEME.ink).move_to(o + np.array([W / 2, -H / 2, 0]))), run_time=0.9)
    _say(scene, intro or f"A product is an area: {name} + {a} one way, {name} + {b} the other.")
    parts = ((square, x2, sums[1][:2]), (right, bx, sums[1][2:4]), (under, ax, sums[1][4:6]), (units, str(a * b), sums[1][6:]))
    names = VGroup()
    for i, (group, latex, term) in enumerate(parts):
        lab = name_of(group, latex)
        if i in (1, 2):
            # A label over strips needs one plain patch to sit on.
            lab = VGroup(RoundedRectangle(width=lab.width + 0.16, height=lab.height + 0.14, corner_radius=0.06, stroke_width=0)
                         .set_fill(accent(i), 1).move_to(lab), lab)
        names.add(lab)
        scene.play(LaggedStart(*[FadeIn(m, scale=0.8) for m in group], lag_ratio=0.08), run_time=0.6)
        scene.play(FadeIn(lab), FadeIn(term, shift=LEFT * 0.1), run_time=0.45)
    # One group from here on, so fading a piece never lifts it over its own label.
    whole = VGroup(square, right, under, units, names)
    scene.remove(*square, *right, *under, *units, *names)
    scene.add(whole)
    if squared:
        _say(scene, f"The two strips are the part people forget: {a}{name} and {a}{name}." if a > 1 else "The two strips are the part people forget.")
    else:
        _say(scene, "Four pieces, so four products.")
    scene.play(*[g.animate.set_opacity(0.25) for g in (square, units, names[0], names[3])], run_time=0.5)
    scene.play(rise_in(sums[2]), run_time=0.8)
    scene.play(*[g.animate.set_opacity(1) for g in (square, units, names[0], names[3])], run_time=0.5)
    _say(scene, f"The strips are alike, so they add: {a + b}{name}.")
    return a + b, a * b


# ---------------------------------------------------------------------------
# Fraction bars: n1/d1 +- n2/d2
# ---------------------------------------------------------------------------

def fraction(scene, n1: int, d1: int, n2: int, d2: int, op: str = "+", intro: str = ""):
    """Two bars cut differently, recut into the same size pieces, then joined."""
    stage, notes = _split(0.34)
    ans = Fraction(n1, d1) + Fraction(n2, d2) * (1 if op == "+" else -1)
    cut = d1 * d2 // math.gcd(d1, d2)
    p, q = n1 * cut // d1, n2 * cut // d2
    total = p + q if op == "+" else p - q
    wholes = max(1, math.ceil(total / cut))
    W = stage.w - 0.2
    bar_h = min(0.85, (stage.h - 0.9) / 3)
    x0 = stage.x0 + 0.1
    gap = (stage.h - 3 * bar_h) / 2.4
    ys = [stage.y1 - bar_h / 2 - i * (bar_h + gap) for i in range(3)]
    tones = [accent(0), accent(1)]
    empty = _mix(THEME.background, THEME.ink, 0.13)

    def bar(y, n, d, tone, width=W, x=x0):
        g = VGroup()
        for i in range(d):
            c = Rectangle(width=width / d, height=bar_h, stroke_width=2.5, stroke_color=THEME.background)
            c.set_fill(tone if i < n else empty, 1).move_to([x + width / d * (i + 0.5), y, 0])
            g.add(c)
        return g

    one, two = bar(ys[0], n1, d1, tones[0]), bar(ys[1], n2, d2, tones[1])
    f = lambda n, d: r"\frac{" + str(n) + "}{" + str(d) + "}"
    sign = "+" if op == "+" else "-"
    lines = VGroup(tex(f(n1, d1), sign, f(n2, d2)), tex("=", f(p, cut), sign, f(q, cut)), tex("=", f(total, cut)))
    simple = ans.denominator != cut and ans != 0
    if simple or ans.denominator == 1:
        lines[2].add(tex("=", str(ans.numerator) if ans.denominator == 1 else f(ans.numerator, ans.denominator)).next_to(lines[2], RIGHT, buff=0.2))
    lines.arrange(DOWN, buff=0.45, aligned_edge=LEFT)
    for i, k in ((0, 0), (1, 1)):
        lines[i][k].set_color(tones[0])
        lines[i][k + 2].set_color(tones[1])
    notes.fit(lines, grow=False)

    scene.play(LaggedStart(*[FadeIn(c) for c in one], lag_ratio=0.1), run_time=0.8)
    scene.play(LaggedStart(*[FadeIn(c) for c in two], lag_ratio=0.1), Write(lines[0]), run_time=0.9)
    if d1 != d2:
        _say(scene, intro or "The pieces are different sizes, so you can't count them together yet.")
        one2, two2 = bar(ys[0], p, cut, tones[0]), bar(ys[1], q, cut, tones[1])
        scene.play(FadeIn(one2), FadeIn(two2), run_time=0.9)
        scene.remove(one, two)
        one, two = one2, two2
        scene.play(FadeIn(lines[1], shift=UP * 0.1), run_time=0.5)
        _say(scene, f"Cut both into {cut} equal pieces. Same amounts, matching sizes.")
    else:
        _say(scene, intro or "Same size pieces, so just count them.")
        scene.play(FadeIn(lines[1], shift=UP * 0.1), run_time=0.4)
    # The answer bar: one whole, or two side by side when it spills over.
    ww = (W - 0.25 * (wholes - 1)) / wholes
    slots = VGroup(*[c for i in range(wholes) for c in bar(ys[2], 0, cut, empty, ww, x0 + i * (ww + 0.25))])
    scene.play(FadeIn(slots), run_time=0.4)
    source = [*one[:p], *two[:q]] if op == "+" else [*one[:p]]
    flying = [c.copy() for c in source]
    scene.play(LaggedStart(*[c.animate.stretch_to_fit_width(slots[i].width).move_to(slots[i]) for i, c in enumerate(flying)],
                           lag_ratio=0.06), run_time=1.6, rate_func=SMOOTH)
    if op == "-":
        gone = flying[p - q:p]
        scene.play(*[c.animate.set_fill(tones[1]) for c in gone], run_time=0.4)
        scene.play(LaggedStart(*[FadeOut(c, shift=DOWN * 0.5) for c in gone], lag_ratio=0.08), run_time=0.9)
    scene.play(FadeIn(lines[2], shift=UP * 0.1), run_time=0.6)
    _say(scene, f"Count the pieces: {total} out of {cut}.")
    # The usual mistake, shown to fail: tops plus tops over bottoms plus bottoms always lands between
    # the two fractions, so it comes to less than the bigger one did alone.
    wrong, most = Fraction(n1 + n2, d1 + d2), max(Fraction(n1, d1), Fraction(n2, d2))
    if op == "+" and wrong < most:
        row = 0 if most == Fraction(n1, d1) else 1
        n, d = ((n1, d1), (n2, d2))[row]
        x = x0 + W * float(wrong)
        mark = VGroup(Line([x, ys[row] + bar_h / 2 + 0.12, 0], [x, ys[row] - bar_h / 2 - 0.12, 0], stroke_width=9, color=accent(2)),
                      _words(f"{n1 + n2}/{d1 + d2}", 28, accent(2)).move_to([x, ys[row] - bar_h / 2 - 0.36, 0])).set_z_index(6)
        others = [m for m in (one, two, VGroup(*slots, *flying)) if m is not (one, two)[row]]
        scene.play(FadeIn(mark, shift=DOWN * 0.15), *[m.animate.set_opacity(0.3) for m in others], run_time=0.6)
        _say(scene, f"Add tops and bottoms and you get {n1 + n2}/{d1 + d2}.")
        _say(scene, f"That is less than the {n}/{d} you started with, so it can't be right.")
    return ans


# ---------------------------------------------------------------------------
# Flow: how something works, part by part
# ---------------------------------------------------------------------------

def flow(scene, nodes, links, layout: str = "line", intro: str = ""):
    """Labelled drawings joined by arrows; something travels each arrow in turn
    while the caption says what that step does."""
    room = _room()
    n = len(nodes)
    spots: list[np.ndarray] = []
    if layout == "cycle" and n >= 3:
        rx, ry = room.w / 2 - 1.3, room.h / 2 - 1.05
        if _wide():
            rx = min(rx, 4.9)
        for i in range(n):
            t = PI / 2 - 2 * PI * i / n
            spots.append(room.center + np.array([rx * math.cos(t), ry * math.sin(t), 0.0]))
    else:
        per = min(n, 4 if n in (4, 7, 8) else 3 if n in (3, 5, 6) else n) if _wide() else 2 if n > 4 else 1
        if _wide() and n == 5:
            per = 5
        rows = math.ceil(n / per)
        for i in range(n):
            r, c = divmod(i, per)
            here = per if r < rows - 1 or n % per == 0 else n % per
            if r % 2 and layout != "grid":
                c = per - 1 - c if here == per else per - 1 - c       # snake back, so arrows stay short
            spots.append(np.array([room.x0 + room.w * (c + 0.5) / per, room.y1 - room.h * (r + 0.5) / rows, 0.0]))
    gaps = [np.linalg.norm(spots[i] - spots[j]) for i in range(n) for j in range(i)] or [4.0]
    size = min(1.6, min(gaps) * 0.42)
    where: dict[str, VGroup] = {}
    for node, at_ in zip(nodes, spots):
        art = prop(node["prop"], size, width=size * 1.25)
        if node["prop"] == "token":
            first = next((ch for ch in node["label"] if ch.isalnum()), "?").upper()
            art.add(heading(first, 40, "#0E1F21").scale_to_fit_height(size * 0.36).move_to(art))
        lab = mk.centre_lines(Text(mk._wrap(node["label"], 16, 2), font_size=27, line_spacing=0.8, color=THEME.ink))
        if lab.width > min(gaps) * 0.85:
            lab.scale_to_fit_width(min(gaps) * 0.85)
        g = VGroup(art, lab.next_to(art, DOWN, buff=0.14))
        where[node["id"]] = g.shift(at_ + UP * 0.25 - art.get_center())
    scene.play(LaggedStart(*[FadeIn(g, shift=UP * 0.25) for g in where.values()], lag_ratio=0.2), run_time=0.6 + 0.25 * n)
    if intro:
        _say(scene, intro)

    def edge(a, b, bend):
        """From the rim of one drawing to the rim of the next, bent as little as
        it takes to stay off every other drawing and label."""
        ga, gb = where[a], where[b]
        ca, cb = ga.get_center(), gb.get_center()

        def rim(g, dirn):
            hw, hh = g.width / 2 + 0.16, g.height / 2 + 0.14
            s = min(hw / abs(dirn[0]) if abs(dirn[0]) > 1e-6 else 1e9, hh / abs(dirn[1]) if abs(dirn[1]) > 1e-6 else 1e9)
            return g.get_center() + dirn * s

        def way(bend):
            # A bent arrow leaves and lands along its own curve, not along the straight line.
            d = (cb - ca) / max(np.linalg.norm(cb - ca), 1e-6)
            lean = bend / 2 if abs(bend) > 0.6 else 0.0
            s, e = rim(ga, rotate_vector(d, -lean)), rim(gb, rotate_vector(-d, lean))
            return ArcBetweenPoints(s, e, angle=bend) if bend else Line(s, e)

        def hits(path):
            pts = [path.point_from_proportion(k / 24) for k in range(25)]
            off = sum(not (room.x0 <= p[0] <= room.x1 and room.y0 - 0.1 <= p[1] <= room.y1 + 0.1) for p in pts)
            return off + sum(abs(p[0] - g.get_center()[0]) < g.width / 2 + 0.12 and abs(p[1] - g.get_center()[1]) < g.height / 2 + 0.12
                             for k, g in where.items() if k not in (a, b) for p in pts)

        tries = [bend] + [s * t for t in (0.55, 0.9, 1.3, 1.7, 2.1) for s in (1, -1)]
        bend = min(tries, key=lambda t: (hits(way(t)), tries.index(t)))
        path = way(bend)
        kw = dict(stroke_width=5, color=THEME.muted)
        s, e = path.get_start(), path.get_end()
        if bend:
            return CurvedArrow(s, e, angle=bend, tip_length=0.2, **kw), path
        return Arrow(s, e, buff=0, max_tip_length_to_length_ratio=0.22, tip_length=0.2, **kw), path

    seen: set[tuple[str, str]] = set()
    pace = 1.5 if len(links) <= 5 else 1.1
    for link in links:
        a, b = link["from"], link["to"]
        both = (b, a) in seen or any((q["from"], q["to"]) == (b, a) for q in links)
        bend = -0.55 if layout == "cycle" and n >= 3 else 0.5 if both else 0.0
        seen.add((a, b))
        arrow, way = edge(a, b, bend)
        if link.get("label"):
            scene.caption(link["label"])
        scene.play(Create(arrow), run_time=0.45)
        cargo = prop(link["carry"], 0.55, width=0.7) if link.get("carry") else Dot(radius=0.13, color=accent(0))
        cargo.move_to(way.get_start())
        scene.play(FadeIn(cargo, scale=0.4), arrow.animate.set_color(accent(0)), run_time=0.25)
        scene.play(MoveAlongPath(cargo, way), run_time=pace * 0.7, rate_func=rate_functions.ease_in_out_sine)
        scene.play(FadeOut(cargo, scale=0.4), where[b][0].animate(rate_func=rate_functions.there_and_back).scale(1.15), run_time=0.45)
        if link.get("label"):
            _hold(scene, max(0.3, 0.24 * len(link["label"].split()) - 1.2))
    return n


# ---------------------------------------------------------------------------

def facts(kind: str, **p):
    """The values a picture shows, without drawing it (compared with lib/pictures.ts in tests)."""
    if kind == "balance":
        return [(p["d"] - p["b"]) / (p["a"] - p["c"])]
    if kind == "journey":
        t = _meeting(p["movers"], p["duration"])
        return [] if t is None else [t, _where(p["movers"][0], t)]
    if kind == "throw":
        return list(_flight(p["height"], p["speed"], p["gravity"]))
    if kind == "fill":
        return [_filling(p["capacity"], p["start"], p["rate_in"], p["rate_out"])]
    if kind == "blocks":
        return [p["l"] * p["w"] * p["h"]]
    if kind == "tiles":
        return [p["a"] + p["b"], p["a"] * p["b"]]
    if kind == "fraction":
        f = Fraction(p["n1"], p["d1"]) + Fraction(p["n2"], p["d2"]) * (1 if p["op"] == "+" else -1)
        return [f.numerator, f.denominator]
    return []
