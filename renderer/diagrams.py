"""diagrams: cutaway drawings of the things every school teaches.

A model may choose one of these; it cannot change what one says. The drawing,
the order and every sentence are written here and were checked by hand, because
a labelled diagram with a wrong label is worse than none.
"""

from __future__ import annotations

import math

import numpy as np
from manim import (
    DOWN, LEFT, ORIGIN, PI, RIGHT, UP,
    ArcBetweenPoints, Arrow, Circle, Create, Dot, Ellipse, FadeIn, FadeOut, GrowArrow, LaggedStart, Line, Polygon,
    Rectangle, RoundedRectangle, Sector, ValueTracker, VGroup, VMobject,
    linear,
)

from atlas import _Route, _indent, _label, _panel, _pin, _talk, _within, layers
from motionkit import THEME, accent, heading, prop
from picturekit import SMOOTH, Box, _hold, _mix, _room, _say, _wide, _words, live

__all__ = ["DIAGRAMS", "diagram"]


def _smooth(points, closed: bool = True, **style) -> VMobject:
    pts = [np.array([p[0], p[1], 0.0]) for p in points]
    return VMobject(**style).set_points_smoothly(pts + [pts[0]] if closed else pts)


def _callouts(scene, pic: Box, notes: Box, parts, pause: bool = True):
    """Name each part in turn: light it, draw a leader to its name, and say what it does.
    parts: (name, colour, anchor point, sentence, mobject to light or None)."""
    n = len(parts)
    slot = notes.h / n
    # Names go down the side in the order of their parts' height, so leaders do not cross.
    # Under it they are numbered instead, so they go down in the order they are told.
    order = sorted(range(n), key=lambda i: -parts[i][2][1]) if _wide() else list(range(n))
    seat = {i: k for k, i in enumerate(order)}
    for i, (name, tone, at, line, mob) in enumerate(parts):
        at = np.array([at[0], at[1], 0.0])
        t = heading(name, 28, tone)
        _within(t, notes.w - 0.2 - _indent(), slot * 0.8)
        y = notes.y1 - slot * (seat[i] + 0.5)
        t.move_to([notes.x0 + 0.15 + _indent() + t.width / 2, y, 0])
        lead = _pin(at, i + 1, [notes.x0 + 0.15, y], tone)
        lit = [mob.animate.set_stroke(accent(0), 6)] if mob is not None else []
        old = (mob.get_stroke_color(), mob.get_stroke_width()) if mob is not None else None
        scene.play(Create(lead), FadeIn(t, shift=LEFT * 0.1), *lit, run_time=0.5)
        _say(scene, line)
        if mob is not None:
            scene.play(mob.animate.set_stroke(old[0], old[1]), run_time=0.2)


def _sides(part: float = 0.36):
    room = _room()
    return room.cut_right(part) if _wide() else room.cut_bottom(0.44)


# ---------------------------------------------------------------------------

def _plantcell(scene):
    pic, notes = _sides(0.36)
    c, w, h = pic.center, min(pic.w, pic.h * 1.55), min(pic.h, pic.w / 1.2)

    def at(x, y):
        return c + np.array([x * w / 2, y * h / 2, 0])

    wall = RoundedRectangle(width=w, height=h, corner_radius=0.45, stroke_width=0).set_fill("#2A8A5E", 1).move_to(c)
    membrane = RoundedRectangle(width=w - 0.34, height=h - 0.34, corner_radius=0.36, stroke_width=5, color="#FFCB1F").set_fill("#BFE8CF", 1).move_to(c)
    vacuole = _smooth([at(-0.38, 0.52), at(0.1, 0.62), at(0.4, 0.3), at(0.34, -0.3), at(0.0, -0.5), at(-0.4, -0.42), at(-0.5, 0.05)], stroke_width=4, color="#2F86B5").set_fill("#7CCBEA", 1)
    nucleus = Circle(radius=h * 0.15, stroke_width=4, color="#A83521").set_fill("#FF8A70", 1).move_to(at(0.68, 0.36))
    core = Circle(radius=h * 0.055, stroke_width=0).set_fill("#A83521", 1).move_to(at(0.66, 0.38))
    greens = VGroup()
    for x, y, a in ((-0.72, 0.62, 0.5), (-0.74, -0.1, 1.4), (-0.55, -0.72, 0.1), (0.05, -0.76, -0.1), (0.42, 0.78, 0.05)):
        e = Ellipse(width=h * 0.24, height=h * 0.13, stroke_width=3, color="#1F6B48").set_fill("#4FC68D", 1)
        g = VGroup(e, *[Line([-h * 0.07 + k * h * 0.07, -h * 0.035, 0], [-h * 0.07 + k * h * 0.07, h * 0.035, 0], stroke_width=3, color="#1F6B48") for k in range(3)])
        greens.add(g.rotate(a).move_to(at(x, y)))
    power = VGroup()
    for x, y, a in ((0.72, -0.3, 0.9), (0.55, -0.74, -0.2)):
        e = Ellipse(width=h * 0.2, height=h * 0.1, stroke_width=3, color="#7A4526").set_fill("#D79A62", 1)
        zig = VMobject(stroke_width=3, color="#7A4526").set_points_as_corners([[(-0.07 + 0.028 * k) * h, (0.022 if k % 2 else -0.022) * h, 0] for k in range(6)])
        power.add(VGroup(e, zig).rotate(a).move_to(at(x, y)))
    scene.play(FadeIn(wall), FadeIn(membrane), run_time=0.6)
    scene.play(FadeIn(vacuole, scale=0.8), FadeIn(VGroup(nucleus, core), scale=0.6), LaggedStart(*[FadeIn(g, scale=0.5) for g in [*greens, *power]], lag_ratio=0.08), run_time=1.0)
    _callouts(scene, pic, notes, [
        ("Cell wall", "#4FC68D", at(0.97, 0.75), "The wall is stiff. It holds the cell's shape.", wall),
        ("Cell membrane", "#FFCB1F", at(0.935, 0.05), "The membrane controls what goes in and out.", None),
        ("Nucleus", "#FF8A70", at(0.68, 0.3), "The nucleus holds the DNA: the instructions for the cell.", nucleus),
        ("Chloroplasts", "#4FC68D", at(0.42, 0.78), "Chloroplasts catch light and use it to make sugar.", None),
        ("Mitochondria", "#D79A62", at(0.72, -0.3), "Mitochondria release energy from sugar.", None),
        ("Vacuole", "#7CCBEA", at(0.3, 0.02), "The vacuole is a big store of sap. Full, it keeps the cell firm.", vacuole),
        ("Cytoplasm", "#BFE8CF", at(0.86, -0.74), "Cytoplasm fills the rest. Most of the cell's reactions happen here.", None),
    ])
    _say(scene, "Animal cells have no cell wall, no chloroplasts and no big vacuole.")


def _volcano(scene):
    room = _room()
    pic, notes = _sides(0.3)
    ground = pic.y0 + pic.h * 0.42
    cx, top = pic.center[0], pic.y1 - pic.h * 0.2
    half = min(pic.w * 0.42, 3.4)
    crust = Rectangle(width=pic.w, height=ground - pic.y0, stroke_width=0).set_fill("#5B3A24", 1).move_to([pic.center[0], (ground + pic.y0) / 2, 0])
    bands = VGroup(*[Rectangle(width=pic.w, height=0.07, stroke_width=0).set_fill("#7A4F32", 1).move_to([pic.center[0], pic.y0 + (ground - pic.y0) * f, 0]) for f in (0.35, 0.7)])
    cone = Polygon([cx - half, ground, 0], [cx - 0.42, top, 0], [cx + 0.42, top, 0], [cx + half, ground, 0], stroke_width=0).set_fill("#82968F", 1)
    strata = VGroup(*[Polygon([cx - half * f, ground, 0], [cx - 0.42 * f, top - (1 - f) * 0.9, 0], [cx + 0.42 * f, top - (1 - f) * 0.9, 0], [cx + half * f, ground, 0], stroke_width=0).set_fill(t, 1)
                      for f, t in ((0.78, "#6E827C"), (0.55, "#82968F"), (0.32, "#6E827C"))])
    ch_y, ch_h = pic.y0 + (ground - pic.y0) * 0.42, (ground - pic.y0) * 0.62
    chamber = Ellipse(width=half * 1.25, height=ch_h, stroke_width=0).set_fill("#D44A32", 1).move_to([cx, ch_y, 0])
    core = Ellipse(width=half * 0.85, height=ch_h * 0.6, stroke_width=0).set_fill("#FF7F62", 1).move_to([cx, ch_y, 0])
    rise = ValueTracker(0.0)
    base = ch_y + ch_h * 0.4
    tube = Rectangle(width=0.36, height=top - base, stroke_width=0).set_fill("#3A2A20", 1).move_to([cx, (top + base) / 2, 0])

    def magma():
        h = max((top - base) * rise.get_value(), 0.01)
        return Rectangle(width=0.36, height=h, stroke_width=0).set_fill("#FF7F62", 1).move_to([cx, base + h / 2, 0])

    column = live(magma)
    scene.play(FadeIn(crust), FadeIn(bands), FadeIn(cone), FadeIn(strata), run_time=0.7)
    scene.play(FadeIn(VGroup(chamber, core), scale=0.8), FadeIn(tube), run_time=0.6)
    scene.add(column)

    seats = {}

    def name(text, tone, y, at):
        t = heading(text, 28, tone)
        _within(t, notes.w - 0.15 - _indent())
        t.move_to([notes.x0 + 0.12 + _indent() + t.width / 2, y, 0])
        seats[text] = len(seats) + 1
        lead = _pin(at, seats[text], [notes.x0 + 0.12, y], tone)
        scene.play(Create(lead), FadeIn(t), run_time=0.45)

    lines = [notes.y1 - notes.h * f for f in ((0.1, 0.36, 0.62, 0.88) if _wide() else (0.88, 0.62, 0.36, 0.1))]
    name("Magma chamber", accent(2), lines[3], np.array([cx + half * 0.35, ch_y, 0]))
    _say(scene, "Deep down, rock melts. The hot liquid rock is called magma.")
    bubbles = VGroup(*[Dot([cx + half * 0.38 * math.sin(7 * k), ch_y + ch_h * 0.28 * math.cos(5 * k), 0], radius=0.05 + 0.02 * (k % 3), color="#FFCB1F") for k in range(12)])
    scene.play(LaggedStart(*[FadeIn(b, scale=0.3) for b in bubbles], lag_ratio=0.05), run_time=0.7)
    _say(scene, "Gas in it forms bubbles, like a shaken fizzy drink, and the pressure builds.")
    name("Vent", accent(1), lines[2], np.array([cx, ground + (top - ground) * 0.35, 0]))
    scene.caption("Magma is lighter than the rock around it, so it pushes up the vent.")
    scene.play(rise.animate.set_value(1), run_time=2.4, rate_func=SMOOTH)
    _hold(scene, 1.2)
    name("Crater", accent(3), lines[1], np.array([cx + 0.3, top, 0]))
    # Everything thrown out follows a real falling path.
    clock = ValueTracker(0.0)
    rng = np.random.default_rng(3)
    shots = [(rng.uniform(-1.3, 1.3), rng.uniform(1.6, 2.9), rng.uniform(0, 1.0), rng.uniform(0.05, 0.11)) for _ in range(26)]
    g_ = 4.5

    def spray():
        out = VGroup()
        for vx, vy, t0, r in shots:
            t = (clock.get_value() - t0)
            if t < 0:
                continue
            t %= 1.5
            x, y = cx + vx * t, top + vy * t - g_ * t * t / 2
            slope = top - (abs(x - cx) - 0.42) * (top - ground) / (half - 0.42)
            if y > max(min(slope, top) - 0.05, ground) and y < room.y1 + 0.3:
                out.add(Dot([x, y, 0], radius=r, color="#FFCB1F" if r > 0.08 else "#FF7F62"))
        return out if len(out) else VGroup(Dot([cx, top, 0], radius=0.01, color="#FF7F62"))

    def rivers():
        f = min(1.0, max(0.0, clock.get_value() - 0.6) / 3.0)
        out = VGroup()
        for s in (-1, 1):
            a = np.array([cx + s * 0.36, top, 0])
            b = np.array([cx + s * half, ground, 0])
            out.add(Line(a, a + (b - a) * max(f * (0.9 if s > 0 else 0.6), 0.01), stroke_width=13, color="#FF7F62"))
        return out

    lava, bits = live(rivers), live(spray)
    scene.add(lava, bits)
    _talk(scene, "At the top the pressure is let go, and it erupts.", clock, least=2.6)
    name("Lava", accent(2), lines[0], np.array([cx + half * 0.45, ground + (top - ground) * (1 - 0.45) + 0.08, 0]))
    _talk(scene, "Once magma is out in the open it is called lava.", clock, least=2.2)
    _talk(scene, "It cools into new rock. Layer on layer, that is how the mountain was built.", clock)
    lava.clear_updaters()
    bits.clear_updaters()


def _river(scene):
    room = _room()
    wide = _wide()
    low = room.y0 + (1.95 if wide else 3.2)
    x0, x1 = room.x0, room.x1

    def bed(x):
        """Height of the river along its course: steep, then nearly flat."""
        f = (x - x0) / (x1 - x0)
        return low + 0.2 + (room.y1 - 0.35 - low - 0.2) * math.exp(-3.4 * f)

    xs = np.linspace(x0, x1 - 1.5, 60)
    land = Polygon(*[[x, bed(x), 0] for x in xs], [x1 - 1.5, low - 0.1, 0], [x0, low - 0.1, 0], stroke_width=0).set_fill("#2A8A5E", 1)
    sea = Rectangle(width=1.5, height=bed(x1 - 1.5) - low + 0.1, stroke_width=0).set_fill("#2F86B5", 1)
    sea.move_to([x1 - 0.75, low - 0.1 + sea.height / 2, 0])
    course = VMobject(stroke_width=9, color="#7CCBEA").set_points_as_corners([[x, bed(x), 0] for x in xs])
    peak = Polygon([x0, bed(x0), 0], [x0, room.y1, 0], [x0 + 0.5, bed(x0 + 0.5), 0], stroke_width=0).set_fill("#82968F", 1)
    scene.play(FadeIn(land), FadeIn(peak), FadeIn(sea), run_time=0.7)
    scene.play(Create(course), run_time=1.6)
    _say(scene, "This is one river from the side: it starts high up and ends at the sea.")
    stages = [
        (0.13, "Upper course", accent(1), 0.55, 0.38, "v", "Near the source it is narrow, shallow and steep. It cuts down and makes a V-shaped valley."),
        (0.45, "Middle course", accent(3), 1.15, 0.55, "u", "Streams join it, so it grows wider and deeper. It cuts sideways and starts to bend: meanders."),
        (0.76, "Lower course", accent(0), 1.95, 0.8, "f", "Near the mouth it is wide and deep, on flat land. It drops the mud it was carrying."),
    ]
    slot = room.w / 3
    base = low - 0.35
    boat = prop("leaf", 0.45)
    boat.move_to([x0, bed(x0) + 0.2, 0])
    scene.play(FadeIn(boat), run_time=0.2)
    here = ValueTracker(x0)
    boat.add_updater(lambda m: m.move_to([here.get_value(), bed(here.get_value()) + 0.2, 0]))
    tall = min(1.05, (base - room.y0) - 0.45)
    for i, (f, name, tone, w, d, shape, line) in enumerate(stages):
        x = x0 + (x1 - x0) * f
        scene.play(here.animate.set_value(x), run_time=1.1, rate_func=SMOOTH)
        cx = room.x0 + slot * (i + 0.5)
        scale = min(1.0, slot * 0.86 / 2.5)
        w, d = w * scale, d * scale * tall / 0.85
        top = base - 0.42
        half = slot * 0.44
        title = _within(heading(name, 26, tone), slot * 0.92).move_to([cx, base - 0.12, 0])
        bank = {"v": top, "u": top - 0.12, "f": top - 0.04}[shape]
        floor = top - tall
        if shape == "v":
            cut = [[cx - half, top + 0.0, 0], [cx - w / 2, top - tall * 0.42, 0], [cx, top - tall * 0.42 - d, 0], [cx + w / 2, top - tall * 0.42, 0], [cx + half, top, 0]]
            water = Polygon([cx - w / 2, top - tall * 0.42, 0], [cx, top - tall * 0.42 - d, 0], [cx + w / 2, top - tall * 0.42, 0], stroke_width=0)
        else:
            dd = 0.28 if shape == "u" else 0.12
            cut = [[cx - half, top - dd * 0.4, 0], [cx - w / 2 - 0.1, top - dd, 0], [cx - w / 2, top - dd, 0], [cx - w * 0.32, top - dd - d * 0.85, 0], [cx + w * 0.32, top - dd - d * 0.85, 0], [cx + w / 2, top - dd, 0], [cx + w / 2 + 0.1, top - dd, 0], [cx + half, top - dd * 0.4, 0]]
            water = Polygon(*cut[2:6], stroke_width=0)
        soil = Polygon(*cut, [cx + half, floor - 0.12, 0], [cx - half, floor - 0.12, 0], stroke_width=0).set_fill("#A9683C", 1)
        water.set_fill("#7CCBEA", 1)
        pin = Line([x, bed(x), 0], [cx, base + 0.08, 0], stroke_width=2.5, color=tone)
        scene.play(Create(pin), FadeIn(title), FadeIn(soil), FadeIn(water), run_time=0.6)
        _say(scene, line)
    scene.play(here.animate.set_value(x1 - 1.6), run_time=0.9, rate_func=SMOOTH)
    mouth = heading("Mouth", 26, THEME.ink).move_to([x1 - 0.75, bed(x1 - 1.5) + 0.35, 0])
    scene.play(FadeIn(mouth), run_time=0.3)
    _say(scene, "The three cuts are the same river. It carries far more water at the end than at the start.")
    boat.clear_updaters()


def _circulation(scene):
    pic, notes = _sides(0.3)
    c = pic.center
    W, H = min(pic.w * 0.42, 2.7), pic.h
    red, blue = "#FF6B52", "#4E9BD8"
    heart_y = c[1] + H * 0.02
    lung_y, body_y = pic.y1 - 0.45, pic.y0 + 0.4
    # The heart, seen from the front: its right side is on our left.
    room_ = lambda x, y, tone: RoundedRectangle(width=0.78, height=0.62, corner_radius=0.16, stroke_width=3, color=THEME.background).set_fill(tone, 1).move_to([c[0] + x, heart_y + y, 0])
    ra, rv = room_(-0.42, 0.33, _mix(blue, "#FFFFFF", 0.25)), room_(-0.42, -0.33, blue)
    la, lv = room_(0.42, 0.33, _mix(red, "#FFFFFF", 0.25)), room_(0.42, -0.33, red)
    tags = VGroup(_words("right side", 20).move_to([c[0] - 0.6, heart_y - 0.9, 0]), _words("left side", 20).move_to([c[0] + 0.6, heart_y - 0.9, 0])).set_z_index(9)
    heart = VGroup(ra, rv, la, lv)
    lungs = prop("lungs", 1.05).move_to([c[0], lung_y, 0])
    body = VGroup(prop("person", 1.0).move_to([c[0], body_y, 0]))
    # Two loops. Each is a route the blood follows for ever: heart, out, change colour, back.
    x_out = W
    # The artery to the lungs leaves up the middle, so no two vessels cross.
    up = _Route([[c[0] - 0.42, heart_y - 0.33, 0], [c[0], heart_y - 0.2, 0], [c[0], heart_y + 0.6, 0], [c[0], lung_y, 0],
                 [c[0] + x_out * 0.8, lung_y, 0], [c[0] + x_out * 0.8, heart_y + 0.33, 0], [c[0] + 0.42, heart_y + 0.33, 0]])
    down = _Route([[c[0] + 0.42, heart_y - 0.33, 0], [c[0] + 0.95, heart_y - 0.33, 0], [c[0] + x_out, heart_y - 0.33, 0], [c[0] + x_out, body_y, 0], [c[0], body_y, 0],
                   [c[0] - x_out, body_y, 0], [c[0] - x_out, heart_y + 0.33, 0], [c[0] - 0.42, heart_y + 0.33, 0]])

    turn = {id(up): 3, id(down): 4}         # the point where the blood changes colour

    def tube(route, tone_a, tone_b):
        mid = turn[id(route)]
        a = VMobject(stroke_width=20, color=_mix(THEME.background, tone_a, 0.45)).set_points_as_corners(route.p[:mid + 1])
        b = VMobject(stroke_width=20, color=_mix(THEME.background, tone_b, 0.45)).set_points_as_corners(route.p[mid:])
        return VGroup(a, b)

    t_up, t_down = tube(up, blue, red), tube(down, red, blue)
    clock = ValueTracker(0.0)
    half = {id(up): float(up.s[turn[id(up)]]), id(down): float(down.s[turn[id(down)]])}

    def cells(route, first, second, n):
        g = VGroup()
        for k in range(n):
            d = Dot(radius=0.085, color=first).set_z_index(6)

            def move(m, k=k):
                s = (clock.get_value() * 1.5 + route.length * k / n) % route.length
                m.move_to(route.at(s)).set_color(first if s < half[id(route)] else second)
            d.add_updater(move)
            g.add(d)
        return g

    heart.set_z_index(7)
    scene.play(FadeIn(heart, scale=0.7), FadeIn(tags), run_time=0.6)
    scene.play(FadeIn(lungs), FadeIn(body), FadeIn(t_up), FadeIn(t_down), run_time=0.6)
    lungs.set_z_index(8)
    body.set_z_index(8)
    lungs_name = heading("Lungs", 28, THEME.ink).move_to([notes.x0 + 0.75, lung_y, 0])
    body_name = heading("Rest of the body", 28, THEME.ink)
    _within(body_name, notes.w - 0.2).move_to([notes.x0 + 0.1 + min(body_name.width, notes.w) / 2, body_y, 0])
    if not _wide():
        body_name.move_to([c[0], notes.y1 - 0.35, 0])
    lungs_name.move_to([notes.x0 + 0.1 + lungs_name.width / 2, lung_y, 0])
    key = VGroup(heading("Heart", 28, THEME.ink), *[VGroup(Dot(radius=0.11, color=t), _words(w, 23)).arrange(RIGHT, buff=0.15) for t, w in ((red, "lots of oxygen"), (blue, "little oxygen"))]).arrange(DOWN, aligned_edge=LEFT, buff=0.18)
    _within(key, notes.w - 0.2).move_to([notes.x0 + 0.1 + key.width / 2, notes.center[1], 0])
    scene.play(FadeIn(lungs_name), FadeIn(body_name), FadeIn(key), run_time=0.4)
    a, b = cells(up, blue, red, 14), cells(down, red, blue, 20)
    _say(scene, "Your heart is two pumps side by side. This is it from the front, so its right side is on your left.")
    scene.add(a)
    _talk(scene, "The right side pumps blood to the lungs, where it picks up oxygen and drops off carbon dioxide.", clock)
    _talk(scene, "It comes back to the left side, now full of oxygen.", clock)
    scene.add(b)
    _talk(scene, "The left side pumps it hard, all the way round the body.", clock)
    _talk(scene, "The body uses the oxygen, and the blood comes back to the right side to start again.", clock)
    _talk(scene, "So on each full trip blood goes through the heart twice. Drawn in blue here, but it is really dark red.", clock)
    for g in (a, b):
        for d in g:
            d.clear_updaters()


def _leaf(scene):
    pic, notes = _sides(0.34)
    c = pic.center
    s = min(pic.w / 6.6, pic.h / 5.0)

    def at(x, y):
        return c + s * np.array([x, y, 0])

    leaf = _smooth([at(-1.9, -0.5), at(-0.9, 0.75), at(0.6, 0.95), at(2.1, 0.15), at(0.7, -0.75), at(-0.8, -0.95)], stroke_width=0).set_fill("#2A8A5E", 1)
    vein = VGroup(Line(at(-1.9, -0.5), at(1.95, 0.13), stroke_width=6, color="#4FC68D"), *[Line(at(x, -0.5 + 0.164 * (x + 1.9)), at(x + 0.5, -0.5 + 0.164 * (x + 1.9) + d), stroke_width=4, color="#4FC68D")
                 for x in (-1.0, -0.2, 0.6) for d in (0.55, -0.5)])
    stem = _smooth([at(-1.9, -0.5), at(-2.4, -0.9), at(-2.6, -2.2)], closed=False, stroke_width=14, color="#2A8A5E")
    soil = Rectangle(width=pic.w, height=0.3 * s + 0.1, stroke_width=0).set_fill("#7A4526", 1).move_to([c[0], at(0, -2.25)[1], 0])
    sun = prop("sun", 1.2 * s).move_to(at(-2.3, 1.75))
    scene.play(FadeIn(soil), Create(stem), run_time=0.5)
    scene.play(FadeIn(leaf, scale=0.7), FadeIn(vein), run_time=0.6)
    _say(scene, "A leaf is a kitchen. It needs three things to make food.")
    slot = notes.h / 5
    tones = ["#FFCB1F", "#7CCBEA", "#C4D1CE", "#FF8A70", "#4FC68D"]

    def row(i, text, sub):
        g = VGroup(heading(text, 28, tones[i]), _words(sub, 21, THEME.muted)).arrange(DOWN, aligned_edge=LEFT, buff=0.1)
        _within(g, notes.w - 0.2, slot * 0.92)
        g.move_to([notes.x0 + 0.2 + g.width / 2, notes.y1 - slot * (i + 0.5), 0])
        return FadeIn(g, shift=LEFT * 0.12)

    def stream(points, tone, art=None, n=5, size=0.09):
        r = _Route(points)
        clock = ValueTracker(0.0)
        g = VGroup()
        for k in range(n):
            m = prop(art, 0.36 * s, width=0.4 * s) if art else Dot(radius=size, color=tone)

            def move(q, k=k):
                f = clock.get_value() - k * 0.13
                q.move_to(r.at(min(max(f, 0), 0.999) * r.length))
                q.set_opacity(1 if 0 < f < 1 else 0)
            m.add_updater(move)
            g.add(m)
        return g, clock

    def run(g, clock, *anims):
        scene.add(g)
        scene.play(clock.animate.set_value(1.6), *anims, run_time=2.2, rate_func=linear)
        for m in g:
            m.clear_updaters()
        scene.remove(g)

    scene.play(FadeIn(sun, scale=0.6), row(0, "Light", "from the Sun"), run_time=0.5)
    scene.caption("Light: caught by the green stuff in the leaf, chlorophyll.")
    beams = VGroup(*[Line(at(-1.75, 1.45), at(x, y), stroke_width=6, color="#FFCB1F") for x, y in ((-0.7, 0.5), (0.1, 0.6), (0.9, 0.55))])
    scene.play(LaggedStart(*[Create(b) for b in beams], lag_ratio=0.2), leaf.animate.set_fill("#35A56F", 1), run_time=0.9)
    _hold(scene, 1.4)
    scene.play(beams.animate.set_opacity(0.25), row(1, "Water", "up from the roots"), run_time=0.4)
    scene.caption("Water: drawn up from the soil through the stem.")
    run(*stream([at(-2.6, -2.2), at(-2.4, -0.9), at(-1.9, -0.5), at(0.2, -0.15)], tones[1], "drop"))
    scene.play(row(2, "Carbon dioxide", "in from the air"), run_time=0.4)
    scene.caption("Carbon dioxide: in through tiny holes under the leaf.")

    for k, (sx, sy) in enumerate(((1.6, -1.9), (0.6, -2.0))):
        m = VGroup(Circle(radius=0.3 * s, stroke_width=0).set_fill(tones[2], 1), heading("CO₂", int(22 * s), "#0E1F21")).move_to(at(sx, sy))
        scene.play(FadeIn(m, scale=0.5), run_time=0.2)
        scene.play(m.animate.move_to(at(0.3 + 0.2 * k, -0.4)).set_opacity(0), run_time=0.8, rate_func=SMOOTH)
    _hold(scene, 0.4)
    scene.play(row(3, "Sugar", "food for the plant"), run_time=0.4)
    scene.caption("The light's energy joins them into sugar: food for the plant.")
    cube = VGroup(*[RoundedRectangle(width=0.42 * s, height=0.42 * s, corner_radius=0.06, stroke_width=0).set_fill(tones[3], 1).move_to(at(-0.4 + 0.6 * k, 0.1)) for k in range(3)])
    scene.play(LaggedStart(*[FadeIn(q, scale=0.2) for q in cube], lag_ratio=0.2), run_time=0.8)
    _hold(scene, 1.4)
    scene.play(cube.animate.scale(0.5).move_to(at(-2.4, -1.0)), run_time=1.2, rate_func=SMOOTH)
    scene.play(row(4, "Oxygen", "out into the air"), run_time=0.4)
    scene.caption("Oxygen is left over, so the leaf lets it out. We breathe it.")
    for k in range(3):
        m = VGroup(Circle(radius=0.28 * s, stroke_width=0).set_fill(tones[4], 1), heading("O₂", int(23 * s), "#0E1F21")).move_to(at(0.4 + 0.5 * k, 0.5))
        scene.play(FadeIn(m, scale=0.4, run_time=0.15))
        scene.play(m.animate.move_to(at(1.1 + 0.8 * k, 2.05)), run_time=0.6, rate_func=SMOOTH)
    _hold(scene, 0.6)
    scene.play(FadeOut(cube), run_time=0.2)
    _say(scene, "Carbon dioxide + water, with light → sugar + oxygen. That is photosynthesis.")


def _earth(scene):
    layers(scene, [
        {"label": "Crust", "value": 30, "text": "The crust is thin solid rock. We live on it. Under the oceans it is thinner still."},
        {"label": "Mantle", "value": 2860, "text": "The mantle is hot rock. It is solid, but it creeps very slowly."},
        {"label": "Outer core", "value": 2260, "text": "The outer core is liquid iron and nickel. Its movement makes Earth's magnetic field."},
        {"label": "Inner core", "value": 1220, "text": "The inner core is solid iron and nickel. It is about as hot as the Sun's surface, but squeezed solid."},
    ], "ring", "km", "Cut the Earth open and there are four layers.", whole="globe")


def _turn(clock, value, scene, seconds, *anims):
    scene.play(clock.animate(rate_func=linear).set_value(value), *anims, run_time=seconds)


def _atom(scene):
    """Carbon, because 6 of everything can be counted."""
    pic, notes = _sides(0.36)
    c, r = pic.center, min(pic.w, pic.h) / 2
    red, grey, blue = "#FF7F62", "#9FB3AE", "#7CCBEA"
    shells = VGroup(*[Circle(radius=r * f, stroke_width=2.5, color=THEME.muted).move_to(c) for f in (0.55, 0.92)])
    balls = VGroup()
    for k in range(12):
        ring, count, first = (0.095, 3, 0.4) if k < 3 else (0.225, 9, 0.0)
        a = first + 2 * PI * (k if k < 3 else k - 3) / count
        proton = k in (0, 2) or (k >= 3 and k % 2 == 0)
        balls.add(Circle(radius=r * 0.088, stroke_width=2, color=THEME.background).set_fill(red if proton else grey, 1)
                  .move_to(c + r * ring * np.array([math.cos(a), math.sin(a), 0])))
    clock = ValueTracker(0.0)
    electrons = VGroup()
    for radius, starts, turns in ((0.55, (90, 270), 2), (0.92, (40, 130, 220, 310), 1)):
        for deg in starts:
            e = Dot(radius=max(r * 0.045, 0.08), color=blue)
            e.add_updater(lambda m, q=radius, d=math.radians(deg), t=turns: m.move_to(
                c + r * q * np.array([math.cos(d + 2 * PI * t * clock.get_value()), math.sin(d + 2 * PI * t * clock.get_value()), 0])))
            electrons.add(e)
    scene.play(LaggedStart(*[FadeIn(b, scale=0.4) for b in balls], lag_ratio=0.04), run_time=0.8)
    scene.play(Create(shells), FadeIn(electrons), run_time=0.6)
    scene.caption("One atom of carbon, the stuff in pencils and in you.")
    _turn(clock, 1, scene, 4.0)
    spot = lambda k: balls[k].get_center()
    _callouts(scene, pic, notes, [
        ("Nucleus", "#FFCB1F", c + r * np.array([0.0, 0.29, 0]), "The nucleus is the middle. It holds almost all of the atom's mass.", None),
        ("Protons", red, spot(4), "Protons have a positive charge. This atom has 6, and that is what makes it carbon.", None),
        ("Neutrons", grey, spot(11), "Neutrons have no charge. Most carbon atoms have 6 of them.", None),
        ("Electrons", blue, c + r * 0.92 * np.array([math.cos(math.radians(40)), math.sin(math.radians(40)), 0]),
         "Electrons have a negative charge. 6 of them balance the 6 protons.", None),
    ])
    scene.caption("They are found in shells: 2 in the first, 4 in the next.")
    _turn(clock, 2, scene, 4.0)
    _say(scene, "Not to scale: if the atom were a stadium, the nucleus would be a pea in the middle.")


def _moon(scene):
    room = _room()
    pic, side = room.cut_right(0.32) if _wide() else room.cut_bottom(0.36)
    orbit = min(pic.h / 2 - 0.4, (pic.w - 2.6) / 2)
    c = np.array([pic.x1 - orbit - 0.5, pic.center[1], 0])
    dark, light = "#3A4A52", "#F4F7F5"
    sun = prop("sun", 1.1).move_to([pic.x0 + 0.55, c[1], 0])
    start, stop = pic.x0 + 1.25, c[0] - orbit - 0.5
    rays = VGroup(*[Arrow([start, c[1] + dy, 0], [stop, c[1] + dy, 0], buff=0, stroke_width=4, color="#FFCB1F", max_tip_length_to_length_ratio=0.3)
                    for dy in (-0.9, 0.9)])
    earth = prop("globe", min(1.1, orbit * 0.55)).move_to(c)
    path = Circle(radius=orbit, stroke_width=2, color=THEME.muted).move_to(c)
    clock = ValueTracker(0.0)      # 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter
    size = 0.34

    def spot():
        a = PI + 2 * PI * clock.get_value()
        return c + orbit * np.array([math.cos(a), math.sin(a), 0])

    moon = VGroup(Circle(radius=size, stroke_width=0).set_fill(dark, 1), Sector(radius=size, angle=PI, start_angle=PI / 2, stroke_width=0).set_fill(light, 1))
    offset = moon[1].get_center() - moon[0].get_center()

    def follow(m):
        p = spot()
        m[0].move_to(p)
        m[1].move_to(p + offset)
    moon.add_updater(follow)
    big = min(side.w * 0.36, side.h * 0.3, 1.5)
    at = side.center + UP * (0.2 if _wide() else 0.1)
    disc = Circle(radius=big, stroke_width=0).set_fill(dark, 1).move_to(at)

    def lit():
        t = clock.get_value() % 1.0
        ys = [math.sin(math.radians(d)) for d in range(-90, 91, 6)]
        limb = [math.sqrt(max(0.0, 1 - y * y)) for y in ys]
        edge = math.cos(2 * PI * t)
        near, far = ([(x, y) for x, y in zip(limb, ys)], [(edge * x, y) for x, y in zip(limb, ys)]) if t <= 0.5 \
            else ([(-x, y) for x, y in zip(limb, ys)], [(-edge * x, y) for x, y in zip(limb, ys)])
        return Polygon(*[at + big * np.array([x, y, 0]) for x, y in near + far[::-1]], stroke_width=0).set_fill(light, 0.0 if t < 0.004 or t > 0.996 else 1)

    seen = live(lit)
    head = _within(_words("What we see", 24, THEME.muted), side.w).move_to(at + UP * (big + 0.35))
    scene.play(FadeIn(sun), LaggedStart(*[GrowArrow(a) for a in rays], lag_ratio=0.2), FadeIn(earth), Create(path), FadeIn(moon), run_time=1.0)
    _say(scene, "The Sun always lights up half of the Moon: the half that faces it.")
    scene.play(FadeIn(disc), FadeIn(head), run_time=0.4)
    scene.add(seen)
    name = None
    for value, title, line, seconds in (
            (0.0, "New moon", "Here the lit half faces away from us, so we see nothing.", 0),
            (0.25, "First quarter", "A week later, half of the side we see is lit.", 2.0),
            (0.5, "Full moon", "After two weeks we see the whole lit half.", 2.0),
            (0.75, "Last quarter", "Then we see less of it again.", 2.0),
            (1.0, "New moon", "And after about 29 and a half days it starts again.", 2.0)):
        if seconds:
            _turn(clock, value, scene, seconds, *([FadeOut(name)] if name is not None else []))
        name = _within(heading(title, 30, "#FFCB1F"), side.w).move_to(at + DOWN * (big + 0.4))
        scene.play(FadeIn(name), run_time=0.25)
        _say(scene, line)
    _say(scene, "This is the view from the northern half of the Earth. The Earth's shadow plays no part.")


def _atmosphere(scene):
    """Bottom to top, the way a rocket meets them."""
    room = _room()
    n = 5
    ground = 0.3
    h = (room.h - ground) / n
    rows = [
        ("Troposphere", "0 to 12 km", "#7CCBEA", "This is the air we breathe, and where nearly all weather happens."),
        ("Stratosphere", "12 to 50 km", "#4F9FCC", "The ozone layer is here. It soaks up harmful ultraviolet light."),
        ("Mesosphere", "50 to 85 km", "#2F6F9E", "The coldest layer. Most meteors burn up here."),
        ("Thermosphere", "85 to 600 km", "#23507A", "Very thin air. The Space Station orbits here, and the northern lights glow."),
        ("Exosphere", "above 600 km", "#17324F", "The last few particles, fading away into space."),
    ]
    k = min(1.0, h / 1.0)
    ax = room.x0 + room.w * (0.7 if _wide() else 0.76)

    def art(i, y):
        p = lambda dx, dy: np.array([ax + dx * k, y + dy * k, 0])
        if i == 0:
            return VGroup(prop("cloud", 0.5 * k).move_to(p(-0.8, 0.05)), prop("cloud", 0.4 * k).move_to(p(0.1, -0.12)), prop("plane", 0.42 * k).move_to(p(1.0, 0.2)))
        if i == 1:
            return VGroup(*[Dot(p(-1.5 + 0.25 * j, -0.08 + 0.1 * math.sin(j * 1.7)), radius=0.055 * k, color="#C9B6FF") for j in range(13)],
                          _within(_words("ozone", 20, "#E4DBFF"), 1.2 * k).move_to(p(0, 0.27)))
        if i == 2:
            return VGroup(*[VGroup(Line(p(x, 0.32), p(x + 0.42, -0.1), stroke_width=4, color="#FFCB1F"), Dot(p(x + 0.42, -0.1), radius=0.07 * k, color="#FF8A70")) for x in (-1.1, -0.2, 0.7)])
        if i == 3:
            glow = VGroup(*[_smooth([p(-1.6 + 0.4 * j, -0.26 + 0.05 * q + 0.09 * math.sin(j * 1.5 + q)) for j in range(9)], closed=False, stroke_width=5, color=t) for q, t in enumerate(("#4FC68D", "#8FE3B8"))])
            body = Rectangle(width=0.5 * k, height=0.1 * k, stroke_width=0).set_fill("#C4D1CE", 1)
            wings = VGroup(*[Rectangle(width=0.12 * k, height=0.4 * k, stroke_width=0).set_fill("#FFCB1F", 1).shift(RIGHT * dx * k) for dx in (-0.32, 0.32)])
            return VGroup(glow, VGroup(body, wings).move_to(p(0.7, 0.2)))
        return VGroup(*[Dot(p(dx, dy), radius=0.035 * k, color=THEME.ink) for dx, dy in ((-1.4, 0.1), (-0.7, -0.2), (0.1, 0.25), (0.8, -0.1), (1.4, 0.2))])

    land = Rectangle(width=room.w, height=ground, stroke_width=0).set_fill("#2A8A5E", 1).move_to([room.center[0], room.y0 + ground / 2, 0])
    empty = VGroup(*[Rectangle(width=room.w, height=h, stroke_width=2, color=THEME.muted).set_fill(rows[i][2], 0.12).move_to([room.center[0], room.y0 + ground + h * (i + 0.5), 0]) for i in range(n)])
    scene.play(FadeIn(land), LaggedStart(*[FadeIn(q) for q in empty], lag_ratio=0.15), run_time=0.8)
    _say(scene, "Go straight up from the ground. The air comes in five layers.")
    for i, (name, reach, tone, line) in enumerate(rows):
        y = room.y0 + ground + h * (i + 0.5)
        band = Rectangle(width=room.w, height=h * 1.01, stroke_width=0).set_fill(tone, 1).move_to([room.center[0], y, 0])
        ink = "#0E1F21" if i < 1 else THEME.ink
        text = VGroup(heading(name, 28, ink), _words(reach, 22, ink)).arrange(DOWN, buff=0.08, aligned_edge=LEFT)
        _within(text, room.w * 0.42, h * 0.78)
        text.move_to([room.x0 + 0.3 + text.width / 2, y, 0])
        scene.play(FadeIn(band), FadeOut(empty[i]), run_time=0.35)
        scene.play(FadeIn(text), LaggedStart(*[FadeIn(m) for m in art(i, y)], lag_ratio=0.12), run_time=0.5)
        _say(scene, line)
    _say(scene, "The heights are averages, and the layers are not drawn to scale.")


def _pond(scene):
    room = _room()
    slot = room.w / 4
    top = room.y1 - 0.15
    s = min(slot * 0.62, room.h * 0.26, 1.5)
    y = top - s * 1.25
    water = Rectangle(width=slot * 3, height=s * 1.75, stroke_width=0).set_fill("#4A95C4", 1).move_to([room.x0 + slot * 1.5, y, 0])
    bank = Rectangle(width=slot, height=s * 1.75, stroke_width=0).set_fill("#2A5E48", 1).move_to([room.x0 + slot * 3.5, y, 0])
    x = lambda i: room.x0 + slot * (i + 0.5)
    weed = VGroup(*[_smooth([[x(0) + dx, y - s * 0.75, 0], [x(0) + dx + 0.12 * s, y - s * 0.3, 0], [x(0) + dx - 0.1 * s, y + s * 0.05, 0], [x(0) + dx + 0.06 * s, y + s * r, 0]], closed=False, stroke_width=12, color=t)
                    for dx, r, t in ((-0.35 * s, 0.25, "#4FC68D"), (0.0, 0.5, "#6FDDA6"), (0.35 * s, 0.15, "#4FC68D"))])
    tail = _smooth([[x(1) + 0.12 * s, y, 0], [x(1) + 0.32 * s, y + 0.1 * s, 0], [x(1) + 0.52 * s, y - 0.06 * s, 0]], closed=False, stroke_width=9, color="#2B3A33")
    tadpole = VGroup(tail, Ellipse(width=0.42 * s, height=0.34 * s, stroke_width=0).set_fill("#2B3A33", 1).move_to([x(1) - 0.06 * s, y, 0]), Dot([x(1) - 0.16 * s, y + 0.05 * s, 0], radius=0.04 * s, color=THEME.ink))
    fish = prop("fish", 0.6 * s, width=0.95 * s).move_to([x(2), y, 0])
    heron = prop("heron", 1.35 * s).flip().move_to([x(3), y, 0])
    cast = [("Pondweed", weed, "It starts with a plant. Pondweed makes its own food from sunlight."), ("Tadpole", tadpole, "A tadpole eats the pondweed."),
            ("Perch", fish, "A perch eats the tadpole."), ("Heron", heron, "And a heron eats the perch.")]
    scene.play(FadeIn(water), FadeIn(bank), run_time=0.4)
    for i, (name, art, line) in enumerate(cast):
        label = _within(heading(name, 28, accent(0)), slot * 0.9).move_to([x(i), y - s * 1.12, 0])
        go = [] if not i else [GrowArrow(Arrow([x(i - 1) + slot * (0.24 if i == 3 else 0.33), y + s * 0.62, 0], [x(i) - slot * (0.4 if i == 3 else 0.3), y + s * 0.62, 0], buff=0, stroke_width=6, color=accent(0), max_tip_length_to_length_ratio=0.4))]
        scene.play(FadeIn(art, scale=0.8), FadeIn(label), *go, run_time=0.6)
        _say(scene, line)
    _say(scene, "The arrows point the way the energy goes: from the eaten to the eater.")
    floor = room.y0 + 0.5
    full = max(0.5, y - s * 1.12 - 0.45 - floor)
    for i, units in enumerate((1000, 100, 10, 1)):
        bar = Rectangle(width=slot * 0.5, height=max(full * units / 1000, 0.025), stroke_width=0).set_fill(accent(0), 1)
        bar.move_to([x(i), floor + bar.height / 2, 0])
        scene.play(FadeIn(bar), FadeIn(_words(f"{units:,}", 24).move_to([x(i), floor - 0.27, 0])), run_time=0.35)
        if not i:
            _say(scene, "Say the pondweed holds 1,000 units of energy.")
    _say(scene, "Only about a tenth is passed on each time. The rest is used up in living, or lost as heat.")


def _computer(scene):
    pic, notes = _sides(0.36)
    c, w, h = pic.center, min(pic.w, pic.h * 1.5), min(pic.h, pic.w / 1.2)

    def at(x, y):
        return c + np.array([x * w / 2, y * h / 2, 0])

    def slab(x, y, dx, dy, tone, **k):
        return RoundedRectangle(width=dx * w / 2, height=dy * h / 2, corner_radius=0.07, stroke_width=3, color=THEME.background).set_fill(tone, 1).move_to(at(x, y))

    case = RoundedRectangle(width=w, height=h, corner_radius=0.2, stroke_width=4, color=THEME.muted).set_fill("#22383B", 1).move_to(c)
    board = slab(0.1, 0.2, 1.62, 1.42, "#2A6E52")
    tracks = VGroup(*[Line(at(*a), at(*b), stroke_width=4, color="#8FE3B8") for a, b in (((-0.05, 0.36), (0.36, 0.36)), ((-0.05, 0.24), (0.36, 0.24)), ((-0.34, 0.1), (-0.34, -0.36)), ((-0.22, 0.1), (-0.22, -0.36)))])
    cpu = VGroup(slab(-0.3, 0.36, 0.5, 0.52, "#C4D1CE"), slab(-0.3, 0.36, 0.3, 0.32, "#82968F"))
    ram = VGroup(*[slab(0.42 + 0.17 * i, 0.16, 0.1, 0.62, "#7CCBEA") for i in range(3)])
    disk = VGroup(slab(-0.28, -0.36, 0.62, 0.2, "#B79BE0"), slab(-0.44, -0.36, 0.14, 0.12, "#E4DBFF"))
    blade = 0.11 * h / 2
    fan = VGroup(Circle(radius=blade, stroke_width=3, color=THEME.background).set_fill("#55676F", 1), *[Line(ORIGIN, blade * np.array([math.cos(a), math.sin(a), 0]), stroke_width=4, color="#C4D1CE") for a in np.arange(0, 2 * PI, PI / 3)]).move_to(at(-0.7, -0.77))
    power = VGroup(slab(-0.52, -0.77, 0.7, 0.3, "#82968F"), fan)
    scene.play(FadeIn(case), run_time=0.4)
    scene.play(FadeIn(board), Create(tracks), LaggedStart(*[FadeIn(m, scale=0.85) for m in (cpu, ram, disk, power)], lag_ratio=0.2), run_time=1.0)
    _say(scene, "Take the side off a computer and you find the same few parts.")
    _callouts(scene, pic, notes, [
        ("Processor", "#C4D1CE", at(-0.1, 0.57), "The processor does the work: billions of tiny steps every second.", cpu[0]),
        ("Memory", "#7CCBEA", at(0.76, 0.16), "Memory holds what you are using now. Switch off, and it is empty.", None),
        ("Storage", "#B79BE0", at(-0.02, -0.36), "Storage keeps your files and apps, even with the power off.", disk[0]),
        ("Motherboard", "#4FC68D", at(0.72, -0.34), "The motherboard joins every part to the others.", None),
        ("Power supply", "#C4D1CE", at(-0.22, -0.82), "The power supply turns mains electricity into the low voltage the parts need.", power[0]),
    ])
    photo = prop("painting", 0.3 * h / 2).move_to(disk).set_z_index(30)
    scene.play(FadeIn(photo, scale=0.5), run_time=0.3)
    scene.caption("Open a photo: it is copied from storage into memory.")
    scene.play(photo.animate.move_to(ram), run_time=1.2, rate_func=SMOOTH)
    _hold(scene, 1.2)
    scene.caption("The processor works on it there, and sends it to the screen.")
    scene.play(photo.animate.move_to(cpu), run_time=1.0, rate_func=SMOOTH)
    _hold(scene, 1.6)


def _market(scene):
    """Buyers want 100 - 10p, sellers bring 10p: they meet at 5."""
    room = _room()
    pic, side = room.cut_right(0.34) if _wide() else room.cut_bottom(0.3)
    o = np.array([pic.x0 + 0.75, pic.y0 + 0.6, 0])
    w, h = pic.x1 - o[0] - 0.5, pic.y1 - o[1] - 0.35

    def at(q, p):
        return o + np.array([w * q / 100, h * p / 10, 0])

    buy, sell = "#7CCBEA", "#FF8A70"
    axes = VGroup(Arrow(o, at(104, 0), buff=0, stroke_width=4, color=THEME.muted, max_tip_length_to_length_ratio=0.03), Arrow(o, at(0, 10.6), buff=0, stroke_width=4, color=THEME.muted, max_tip_length_to_length_ratio=0.05))
    names = VGroup(_words("price", 23, THEME.muted).next_to(at(0, 10.2), RIGHT, buff=0.15), _words("cups of lemonade a day", 23, THEME.muted).move_to(at(50, 0) + DOWN * 0.35))
    ticks = VGroup(*[_words(str(p), 22, THEME.muted).move_to(at(0, p) + LEFT * 0.3) for p in (2, 5, 8)])
    demand, supply = Line(at(5, 9.5), at(95, 0.5), stroke_width=7, color=buy), Line(at(5, 0.5), at(95, 9.5), stroke_width=7, color=sell)
    slot = side.h / 3

    def readout(p):
        want, have = 100 - 10 * p, 10 * p
        g = VGroup()
        for i, (label, value, tone) in enumerate((("price", p, THEME.ink), ("buyers want", want, buy), ("sellers bring", have, sell))):
            row = VGroup(_words(label, 23, THEME.muted), heading(str(value), 38, tone)).arrange(DOWN, buff=0.08) if _wide() else VGroup(_words(label, 23, THEME.muted), heading(str(value), 34, tone)).arrange(RIGHT, buff=0.25)
            g.add(_within(row, side.w, slot * 0.9).move_to([side.center[0], side.y1 - slot * (i + 0.5), 0]))
        return g

    def level(p):
        want, have = 100 - 10 * p, 10 * p
        line = Line(at(0, p), at(100, p), stroke_width=3, color=THEME.ink)
        gap = Line(at(min(want, have), p), at(max(want, have), p), stroke_width=12, color="#FFCB1F") if want != have else VGroup()
        return VGroup(line, gap, Dot(at(want, p), radius=0.12, color=buy), Dot(at(have, p), radius=0.12, color=sell))

    scene.play(Create(axes), FadeIn(names), FadeIn(ticks), run_time=0.6)
    scene.play(Create(demand), run_time=0.7)
    scene.play(FadeIn(_within(heading("buyers", 26, buy), 1.6).next_to(at(9, 9.35), RIGHT, buff=0.12)), run_time=0.25)
    _say(scene, "The dearer it is, the fewer cups people buy. That is demand.")
    scene.play(Create(supply), run_time=0.7)
    scene.play(FadeIn(_within(heading("sellers", 26, sell), 1.6).next_to(at(91, 9.35), LEFT, buff=0.12)), run_time=0.25)
    _say(scene, "The dearer it is, the more cups people want to sell. That is supply.")
    now = None
    for p, line in ((8, "At 8, sellers bring 80 cups and only 20 are bought. To sell the rest they drop the price."),
                    (2, "At 2, buyers want 80 cups and there are only 20. Sellers can ask for more."),
                    (5, "At 5, buyers want 50 and sellers bring 50. Nobody has a reason to change it.")):
        new = VGroup(level(p), readout(p))
        scene.play(*([FadeOut(now)] if now is not None else []), FadeIn(new), run_time=0.5)
        now = new
        _say(scene, line)


def _story(scene):
    room = _room()
    foot = room.y0 + room.h * (0.3 if _wide() else 0.36)
    peak = room.y1 - 0.75
    pts = [(0.02, 0.0), (0.17, 0.03), (0.32, 0.38), (0.45, 0.7), (0.58, 1.0), (0.7, 0.62), (0.82, 0.22), (0.98, 0.1)]
    curve = _smooth([[room.x0 + room.w * x, foot + (peak - foot) * y, 0] for x, y in pts], closed=False, stroke_width=8, color=THEME.muted)
    route = _Route([curve.point_from_proportion(k / 120) for k in range(121)])
    base = Line([room.x0, foot - 0.12, 0], [room.x1, foot - 0.12, 0], stroke_width=2, color=THEME.muted)
    tension = _words("tension", 23, THEME.muted).move_to([room.x0 + 0.6, peak, 0])
    up = Arrow([room.x0 + 0.6, foot + 0.4, 0], [room.x0 + 0.6, peak - 0.25, 0], buff=0, stroke_width=4, color=THEME.muted, max_tip_length_to_length_ratio=0.08)
    scene.play(FadeIn(base), Create(curve), run_time=1.0)
    scene.play(FadeIn(tension), GrowArrow(up), run_time=0.4)
    _say(scene, "Most stories have the same shape. Take Cinderella.")
    clock = ValueTracker(0.0)
    done = live(lambda: VMobject(stroke_width=9, color=accent(0)).set_points_as_corners(
        [route.at(min(clock.get_value() * k / 60, 0.9999) * route.length) for k in range(61)]))
    who = Dot(radius=0.17, color=accent(0)).add_updater(lambda m: m.move_to(route.at(min(clock.get_value(), 0.9999) * route.length)))
    scene.add(done, who)
    slot = room.w / 5
    # Where along the curve each part is reached, by its x.
    reach = lambda x: next(k / 400 for k in range(401) if route.at(min(k / 400, 0.9999) * route.length)[0] >= room.x0 + room.w * x - 1e-6 or k == 400)
    for i, (x, name, line) in enumerate((
            (0.12, "Opening", "We meet Cinderella, made to work as a servant at home."),
            (0.36, "Rising action", "She gets to the ball after all, but must leave by midnight."),
            (0.58, "Climax", "The clock strikes twelve. She runs, and loses a shoe. This is the turning point."),
            (0.75, "Falling action", "The prince looks everywhere for the owner of the shoe."),
            (0.97, "Resolution", "The shoe fits. The problem of the story is solved."))):
        tone = "#FF8A70" if i == 2 else accent(1)
        label = _within(_label(name, 9, 2, 27, tone, bold=True), slot * 0.92, foot - room.y0 - 0.3)
        label.move_to([room.x0 + slot * (i + 0.5), foot - 0.35 - label.height / 2, 0])
        scene.play(clock.animate(rate_func=SMOOTH).set_value(reach(x)), run_time=1.2)
        mark = Dot(route.at(min(clock.get_value(), 0.9999) * route.length), radius=0.11, color=tone).set_z_index(10)
        drop = Line(mark.get_center(), label.get_top() + UP * 0.1, stroke_width=2, color=tone)
        scene.play(FadeIn(mark), Create(drop), FadeIn(label), run_time=0.4)
        _say(scene, line)


DIAGRAMS = {"plantcell": _plantcell, "volcano": _volcano, "river": _river, "circulation": _circulation, "leaf": _leaf, "earth": _earth,
            "atom": _atom, "moon": _moon, "atmosphere": _atmosphere, "pond": _pond, "computer": _computer, "market": _market, "story": _story}


def diagram(scene, name: str, intro: str = ""):
    """One of the drawings above. `intro` is ignored on purpose: these say only what was checked."""
    DIAGRAMS[name](scene)
    return name
