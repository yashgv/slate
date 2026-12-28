"""atlas: pictures for the rest of the school day.

picturekit draws number problems about real things; this file draws what the
other subjects need: time to scale, data, layers, comparisons, forces, waves,
circuits, number systems, algorithms. The rules are the same. Each function is
a whole scene, everything on screen follows from the numbers it is given, and
lib/pictures.ts checks those numbers before any of it runs.
"""

from __future__ import annotations

import math

import numpy as np
from manim import (
    DOWN, LEFT, ORIGIN, PI, RIGHT, UP,
    AnnularSector, Arc, ArcBetweenPoints, Arrow, Circle, Create, DashedLine, Dot, FadeIn, FadeOut, Flash,
    GrowArrow, GrowFromEdge, Indicate, LaggedStart, Line, ManimColor, MoveAlongPath, MoveToTarget, Polygon, Rectangle, RoundedRectangle,
    Sector, Text, ValueTracker, VGroup, VMobject, Write,
    linear, rate_functions, rotate_vector,
)

import motionkit as mk
from motionkit import THEME, accent, heading, prop, tex
from picturekit import SMOOTH, Box, Digits, _hold, _mix, _nice, _num, _on, _parts, _room, _say, _wide, _words, live

__all__ = ["timeline", "chart", "layers", "compare", "spectrum", "pyramid", "causes", "numberline", "mean", "triangle",
           "bits", "percent", "place", "search", "cipher", "loop", "circuit", "forces", "wave", "daynight", "particles"]

SINE = rate_functions.ease_in_out_sine


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def _label(text: str, chars: int = 16, lines: int = 2, size: int = 25, color=None, bold: bool = False) -> Text:
    """A short label, wrapped and centred."""
    style = mk._HEAD if bold else {}
    return mk.centre_lines(Text(mk._wrap(str(text), chars, lines), font_size=size, line_spacing=0.8,
                                color=color or THEME.ink, **style))


def _within(mob, w: float, h: float | None = None):
    s = min(1.0, w / max(mob.width, 1e-6), (h or 1e9) / max(mob.height, 1e-6))
    return mob.scale(s) if s < 1 else mob


def _read(text: str) -> float:
    return max(1.2, 0.26 * len(str(text).split()))


def _talk(scene, text: str, clock: ValueTracker, rate: float = 1.0, least: float = 0.0):
    """A caption, while the picture keeps moving."""
    for part in _parts(text) if text else [""]:
        if part:
            scene.caption(part)
        t = max(_read(part) if part else 0, least)
        scene.play(clock.animate.set_value(clock.get_value() + t * rate), run_time=t, rate_func=linear)


def _note(scene, text: str | None, hold: float = 0.7):
    """This item's sentence; with none, the last item's sentence is taken away."""
    if text:
        _say(scene, text)
    else:
        if scene._caption is not None:
            scene.clear_caption()
        _hold(scene, hold)


def _year(v: float) -> str:
    return f"{_num(abs(int(v)))} BC" if v < 0 else str(int(v))


def _pin(at, number: int, side, tone) -> VGroup:
    """Joins a place in a drawing to its name. Beside the drawing, a line does it. Under it, on a tall
    frame, lines would cross each other and the names, so the place and the name carry the same number."""
    at, side = np.array([at[0], at[1], 0.0]), np.array([side[0], side[1], 0.0])
    if _wide():
        return VGroup(Dot(at, radius=0.075, color=THEME.ink), Line(at, side, stroke_width=2.5, color=THEME.ink)).set_z_index(20)

    def badge(p):
        disc = Circle(radius=0.23, stroke_width=3, color=THEME.background).set_fill(THEME.ink, 1)
        return VGroup(disc, heading(str(number), 24, "#0E1F21").move_to(disc)).move_to(p)

    return VGroup(badge(at), badge(side + RIGHT * 0.15)).set_z_index(20)


# How far a name stands in from the edge of its column: past the line's end, or past the number.
def _indent() -> float:
    return 0.15 if _wide() else 0.55


def _comparable(*words) -> bool:
    """"Twice as hot" means nothing in degrees, nor "twice as acidic" in pH."""
    said = " ".join(str(w) for w in words).lower()
    return not any(k in said for k in ("°", "temp", "degree", "ph ", "date", "%"))


def _readable(tone):
    """The same colour, light enough to read as text on a dark board."""
    r, g, b = ManimColor(tone).to_rgb()
    light = 0.21 * r + 0.72 * g + 0.07 * b
    return _mix(tone, THEME.ink, min(0.6, max(0.0, 1.4 * (0.45 - light)))) if light < 0.45 else tone


def _panel(box: Box, tone: float = 0.09) -> RoundedRectangle:
    r = RoundedRectangle(width=box.w, height=box.h, corner_radius=0.18, stroke_width=0)
    return r.set_fill(_mix(THEME.background, THEME.ink, tone), 1).move_to(box.center)


# ---------------------------------------------------------------------------
# Time, to scale
# ---------------------------------------------------------------------------

def timeline(scene, items, intro: str = ""):
    """Events at their true distance apart. A marker travels the line; each event opens as it is reached."""
    items = sorted(items, key=lambda q: q["value"])
    room, n = _room(), len(items)
    lo, hi = items[0]["value"], items[-1]["value"]
    span = max(hi - lo, 1e-6)
    wide = _wide()
    line_len = (room.w - 1.6) if wide else (room.h - 1.0)
    mid = room.center[1] if wide else room.x0 + 1.1

    def at(v):
        f = (v - lo) / span
        return np.array([room.x0 + 0.8 + f * line_len, mid, 0.0]) if wide else np.array([mid, room.y1 - 0.5 - f * line_len, 0.0])

    base = Line(at(lo), at(hi), stroke_width=8, color=_mix(THEME.background, THEME.ink, 0.25))
    step = max(1, _nice(span, 5)) if span >= 3 else 1
    ticks = VGroup()
    v = math.ceil(lo / step) * step
    while v <= hi and span >= 3:
        p = at(v)
        ticks.add(Line(p + (UP if wide else LEFT) * 0.11, p + (DOWN if wide else RIGHT) * 0.11, stroke_width=2, color=THEME.muted))
        v += step

    # Cards are spread evenly so they never collide; a stem ties each to its true place on the line.
    cards, stems = [], []
    for i, it in enumerate(items):
        when = heading(it.get("text2") or _year(it["value"]), 27, accent(0))
        what = _label(it["label"], 15 if wide else 26, 3 if wide else 2, 28)
        parts = [prop(it["prop"], 0.72, width=0.9)] if it.get("prop") else []
        if wide:
            card = VGroup(*parts, when, what).arrange(DOWN, buff=0.1)
            up = i % 2 == 0
            slot = room.w / n
            _within(card, min(slot * 1.75, 3.0), room.h / 2 - 0.75)
            x = room.x0 + slot * (i + 0.5)
            x = min(max(x, room.x0 + card.width / 2), room.x1 - card.width / 2)
            y = mid + (1 if up else -1) * (0.62 + card.height / 2)
            card.move_to([x, y, 0])
            foot = np.array([x, mid + (0.5 if up else -0.5), 0])
        else:
            card = VGroup(*parts, VGroup(when, what).arrange(DOWN, buff=0.06, aligned_edge=LEFT)).arrange(RIGHT, buff=0.2)
            slot = room.h / n
            _within(card, room.x1 - mid - 1.0, slot * 0.86)
            card.move_to([mid + 0.95 + card.width / 2, room.y1 - slot * (i + 0.5), 0])
            foot = np.array([mid + 0.82, card.get_center()[1], 0])
        cards.append(card)
        stems.append(Line(at(it["value"]), foot, stroke_width=2.5, color=THEME.muted))

    scene.play(Create(base), FadeIn(ticks), run_time=0.9)
    if intro:
        _say(scene, intro)
    here = Dot(at(lo), radius=0.15, color=accent(0)).set_z_index(5)
    gone = live(lambda: Line(at(lo), here.get_center() + 1e-4 * RIGHT, stroke_width=8, color=accent(0)))
    scene.add(gone, here)
    prev = lo
    for it, card, stem in zip(items, cards, stems):
        if it["value"] > prev:
            scene.play(here.animate(rate_func=SINE).move_to(at(it["value"])), run_time=0.5 + 1.6 * (it["value"] - prev) / span)
        prev = it["value"]
        pin = Dot(at(it["value"]), radius=0.1, color=THEME.ink).set_z_index(6)
        scene.play(FadeIn(pin, scale=2), Create(stem), FadeIn(card, shift=(DOWN if wide else LEFT) * -0.12), run_time=0.5)
        _note(scene, it.get("text"))
    gone.clear_updaters()
    if span >= 3 and n >= 3:
        gaps = [(b["value"] - a["value"], a, b) for a, b in zip(items, items[1:])]
        big = max(gaps, key=lambda g: g[0])
        if big[0] >= 2 * span / (n - 1) or n <= 4:
            hot = Line(at(big[1]["value"]), at(big[2]["value"]), stroke_width=12, color=accent(2)).set_z_index(4)
            scene.play(Create(hot), run_time=0.6)
            years = round(big[0] * 2) / 2 if big[0] < 10 else round(big[0])
            _say(scene, f"The line is to scale: the longest gap is about {_num(years)} year{'s' if years != 1 else ''}.")
        else:
            _say(scene, f"All of this happened within about {_num(math.ceil(span))} years.")
    return n


# ---------------------------------------------------------------------------
# Data
# ---------------------------------------------------------------------------

def chart(scene, items, layout: str = "bars", unit: str = "", intro: str = ""):
    """Bars, or a line through time. The axis starts at zero and the closing comparison is worked out."""
    room, n = _room(), len(items)
    values = [it["value"] for it in items]
    step = _nice(max(values), 5)
    top = math.ceil(max(values) / step - 1e-9) * step
    x0, x1, y0, y1 = room.x0 + 0.95, room.x1 - 0.2, room.y0 + 0.75, room.y1 - 0.55
    years = layout == "line"

    def y(v):
        return y0 + (y1 - y0) * v / top

    grid, v = VGroup(), 0.0
    while v <= top * 1.001:
        grid.add(Line([x0, y(v), 0], [x1, y(v), 0], stroke_width=1.5 if v else 3, color=_mix(THEME.background, THEME.ink, 0.22 if v else 0.6)))
        t = _words(_num(v), 20, THEME.muted)
        grid.add(t.move_to([x0 - 0.16 - t.width / 2, y(v), 0]))
        v += step
    if unit:
        t = _words(unit, 21, THEME.muted)
        grid.add(t.move_to([room.x0 + t.width / 2, y1 + 0.38, 0]))
    scene.play(LaggedStart(*[FadeIn(g) for g in grid], lag_ratio=0.04), run_time=0.8)
    if intro:
        _say(scene, intro)

    if years:
        ts = [it["at"] for it in items]
        lo, hi = ts[0], ts[-1]

        def x(t):
            return x0 + 0.4 + (x1 - x0 - 0.9) * (t - lo) / (hi - lo)

        pts = [np.array([x(t), y(v), 0]) for t, v in zip(ts, values)]
        names, last = VGroup(), -99.0
        for t, p in zip(ts, pts):
            lab = _words(_year(t), 21, THEME.muted).move_to([p[0], y0 - 0.3, 0])
            if lab.get_left()[0] > last + 0.12 or t == hi:
                if t == hi and names and names[-1].get_right()[0] > lab.get_left()[0] - 0.1:
                    names.remove(names[-1])
                names.add(lab)
                last = lab.get_right()[0]
        scene.play(FadeIn(names), run_time=0.4)
        clock = ValueTracker(lo)

        def track():
            t = clock.get_value()
            out = [pts[0]]
            for (a, pa), (b, pb) in zip(zip(ts, pts), zip(ts[1:], pts[1:])):
                if t >= b:
                    out.append(pb)
                else:
                    out.append(pa + (pb - pa) * max(0.0, (t - a) / (b - a)))
                    break
            return out

        def trace():
            ps = track()
            if len(ps) < 2 or ps[-1][0] - ps[0][0] < 1e-3:
                ps = [ps[0], ps[0] + RIGHT * 1e-3]
            under = Polygon(*ps, [ps[-1][0], y0, 0], [ps[0][0], y0, 0], stroke_width=0).set_fill(accent(1), 0.22)
            top_ = VMobject(stroke_width=7, color=accent(1)).set_points_as_corners(ps)
            return VGroup(under, top_, Dot(ps[-1], radius=0.13, color=accent(0)))

        drawn = live(trace)
        scene.add(drawn)
        for i, (it, p) in enumerate(zip(items, pts)):
            if i:
                scene.play(clock.animate.set_value(ts[i]), run_time=0.6 + 2.4 * (ts[i] - ts[i - 1]) / (hi - lo), rate_func=linear)
            tag = heading(_num(values[i]), 27, accent(0))
            tag.move_to(p + UP * 0.36 + (LEFT * 0.22 if i else RIGHT * 0.1))
            tag.shift(RIGHT * min(0, room.x1 - tag.get_right()[0]))
            scene.play(FadeIn(tag, shift=UP * 0.1), run_time=0.3)
            if it.get("text"):
                _say(scene, it["text"])
        drawn.clear_updaters()
        a, b = values[0], values[-1]
        if not _comparable(unit):
            _hold(scene, 1.2)
        elif a > 0 and b / a >= 1.5:
            _say(scene, f"From {_num(a)} to {_num(b)}: about {_num(round(b / a, 1 if b / a < 10 else 0))} times as much in {_num(hi - lo)} years.")
        elif b > 0 and a / b >= 1.5:
            _say(scene, f"From {_num(a)} down to {_num(b)}: about {_num(round(a / b, 1 if a / b < 10 else 0))} times less in {_num(hi - lo)} years.")
        return n

    slot = (x1 - x0) / n
    big, small = max(range(n), key=lambda i: values[i]), min(range(n), key=lambda i: values[i])
    for i, it in enumerate(items):
        cx = x0 + slot * (i + 0.5)
        h = max(y(it["value"]) - y0, 0.02)
        bar = Rectangle(width=min(slot * 0.62, 1.5), height=h, stroke_width=0).set_fill(accent(1), 1).move_to([cx, y0 + h / 2, 0])
        lab = _within(_label(it["label"], 13, 2, 23), slot * 0.95).move_to([cx, y0 - 0.38, 0])
        num = heading(_num(it["value"]), 27).move_to([cx, y0 + h + 0.24, 0])
        it["_bar"] = bar
        scene.play(FadeIn(lab), GrowFromEdge(bar, DOWN), run_time=0.6)
        scene.play(FadeIn(num, shift=UP * 0.1), run_time=0.25)
        if it.get("text"):
            _say(scene, it["text"])
    if values[small] > 0 and values[big] / values[small] >= 1.3 and _comparable(unit):
        scene.play(items[big]["_bar"].animate.set_fill(accent(0), 1), items[small]["_bar"].animate.set_fill(accent(2), 1), run_time=0.5)
        r = values[big] / values[small]
        _say(scene, f"{items[big]['label']}: about {_num(round(r, 1 if r < 10 else 0))} times as much as {items[small]['label']}.")
    else:
        _hold(scene, 1.5)
    return n


def compare(scene, left, right, items, unit: str = "", intro: str = ""):
    """Two things, row by row. Rows with numbers grow bars outwards from the middle, on one scale per row."""
    room, n = _room(), len(items)
    cx = room.center[0]
    head_h = min(1.7, room.h * 0.3)
    tones = [accent(1), accent(2)]
    wide = _wide()
    gutter = 1.15 if wide else 0.12      # a tall frame has no room for the row's name in the middle: it goes on top
    half = room.w / 2
    for side, who, tone in ((-1, left, tones[0]), (1, right, tones[1])):
        # A plain badge stands for "no drawing of this", which a name in colour says better.
        art = prop(who["prop"], head_h * 0.62, width=1.6) if who.get("prop") not in (None, "", "token") else None
        name = _within(heading(who["label"], 30, tone), half - 1.9)
        g = VGroup(*([art] if art is not None else []), name).arrange(RIGHT, buff=0.25).move_to([cx + side * half / 2, room.y1 - head_h / 2, 0])
        scene.play(FadeIn(g, shift=RIGHT * -side * 0.3), run_time=0.45)
    if intro:
        _say(scene, intro)
    slot = (room.h - head_h) / n
    for i, it in enumerate(items):
        y = room.y1 - head_h - slot * (i + 0.5)
        name = _within(_label(it["label"], *((12, 2) if wide else (30, 1)), 23, THEME.muted), gutter * 2 - 0.2 if wide else room.w - 0.6, slot * 0.66 if wide else slot * 0.3)
        name.move_to([cx, y if wide else y + slot * 0.27, 0])
        band = Rectangle(width=room.w, height=slot * 0.88, stroke_width=0).set_fill(_mix(THEME.background, THEME.ink, 0.07), 1).move_to([cx, y, 0])
        scene.play(FadeIn(band), FadeIn(name), run_time=0.3)
        y -= 0 if wide else slot * 0.13
        a, b = it.get("value"), it.get("value2")
        anims, tags = [], []
        numeric = a is not None and b is not None and max(a, b) > 0 and min(a, b) >= 0
        for side, val, words, tone in ((-1, a, it.get("text"), tones[0]), (1, b, it.get("text2"), tones[1])):
            if numeric:
                reach = (half - gutter - 1.7) * val / max(a, b)
                bar = Rectangle(width=max(reach, 0.04), height=min(slot * 0.42, 0.5), stroke_width=0).set_fill(tone, 1)
                bar.move_to([cx + side * (gutter + bar.width / 2), y, 0])
                num = _words(words if words and len(words) <= 14 and any(ch.isdigit() for ch in words) else _num(val) + ((" " if unit[:1].isalnum() else "") + unit if unit else ""), 24)
                _within(num, 1.25).next_to(bar, RIGHT * side, buff=0.12)
                anims.append(GrowFromEdge(bar, RIGHT * -side))
                tags.append(FadeIn(num))
            else:
                name = it.get("prop" if side < 0 else "prop2")
                art = prop(name, slot * 0.68, width=1.1) if name and wide else None
                space = half - gutter - 0.3 - (art.width + 0.2 if art is not None else 0)
                t = _within(_label(words or "", 24 if wide else 16, 2, 25), space, slot * (0.66 if wide else 0.5))
                cell = VGroup(*([art] if art is not None else []), t).arrange(RIGHT, buff=0.2)
                tags.append(FadeIn(cell.move_to([cx + side * (gutter + (half - gutter) / 2), y, 0]), shift=RIGHT * side * 0.15))
        if anims:
            scene.play(*anims, run_time=0.8, rate_func=SMOOTH)
        scene.play(*tags, run_time=0.35)
        ratio = numeric and min(a, b) > 0 and _comparable(it["label"], it.get("text"), unit)
        if ratio and max(a, b) / min(a, b) >= 1.5:
            r = max(a, b) / min(a, b)
            more = left if a > b else right
            _say(scene, f"{it['label']}: {more['label']} has about {_num(round(r, 1 if r < 10 else 0))} times as much.")
        else:
            _note(scene, "", max(0.8, 0.24 * len((str(it.get("text")) + " " + str(it.get("text2"))).split())))
    return n


def spectrum(scene, items, lo: float, hi: float, name: str = "", intro: str = ""):
    """Everyday things put where they belong on a scale. 0 to 14 is drawn as the pH scale."""
    room = _room()
    ph = lo == 0 and hi == 14
    items = sorted(items, key=lambda q: q["value"])
    x0, x1 = room.x0 + 0.35, room.x1 - 0.35
    y = room.center[1]
    bar_h = 0.55
    stops = ["#D44A32", "#FF8A70", "#FFCB1F", "#4FC68D", "#2F86B5", "#4B5FB0", "#6B3FA0"] if ph else ["#7CCBEA", "#FFCB1F", "#FF7F62"]

    def x(v):
        return x0 + (x1 - x0) * (v - lo) / (hi - lo)

    def tone(v):
        f = (v - lo) / (hi - lo) * (len(stops) - 1)
        i = min(int(f), len(stops) - 2)
        return _mix(stops[i], stops[i + 1], f - i)

    cells = 14 if ph else 24
    w = (x1 - x0) / cells
    bar = VGroup(*[Rectangle(width=w * 1.02, height=bar_h, stroke_width=0)
                 .set_fill(tone(lo + (hi - lo) * (i + 0.5) / cells), 1).move_to([x0 + w * (i + 0.5), y, 0]) for i in range(cells)])
    marks, step = VGroup(), 1 if ph else _nice(hi - lo, 6)
    v = lo
    while v <= hi + 1e-9:
        t = _words(_num(v), 22 if _wide() or not ph else 18, THEME.ink)
        marks.add(t.move_to([x(v), y, 0]).set_color(_on(tone(v))))
        v += step
    marks[0].shift(RIGHT * 0.12)
    marks[-1].shift(LEFT * 0.14)
    scene.play(LaggedStart(*[FadeIn(b) for b in bar], lag_ratio=0.04), run_time=0.9)
    scene.play(FadeIn(marks), run_time=0.3)
    if intro:
        _say(scene, intro)
    # Even slots above and below keep labels apart; stems point at the true value.
    rows = {1: items[0::2], -1: items[1::2]}
    for it in items:
        side = 1 if any(it is q for q in rows[1]) else -1
        row = rows[side]
        k = next(j for j, q in enumerate(row) if q is it)
        slot = (x1 - x0) / len(row)
        cx = 0.5 * (x0 + slot * (k + 0.5)) + 0.5 * x(it["value"])
        lab = _label(it["label"], 14, 2, 24)
        num = _words(_num(it["value"]) + ("" if ph or not name else " " + name), 22, accent(0))
        g = VGroup(*([prop(it["prop"], 0.75, width=0.95)] if it.get("prop") else []), VGroup(lab, num).arrange(DOWN, buff=0.07)).arrange(DOWN, buff=0.1)
        _within(g, slot * 0.92, room.h / 2 - bar_h / 2 - 0.55)
        cx = min(max(cx, room.x0 + g.width / 2), room.x1 - g.width / 2)
        g.move_to([cx, y + side * (bar_h / 2 + 0.5 + g.height / 2), 0])
        tip = np.array([x(it["value"]), y + side * bar_h / 2, 0])
        stem = Line(tip, [cx, y + side * (bar_h / 2 + 0.42), 0], stroke_width=3, color=tone(it["value"]))
        pin = Dot(tip, radius=0.08, color=THEME.ink)
        scene.play(FadeIn(g, shift=DOWN * side * 0.25), Create(stem), FadeIn(pin), run_time=0.5)
        _note(scene, it.get("text"), 0.35)
    if ph:
        _say(scene, "Below 7 is acidic, 7 is neutral, above 7 is alkaline.")
        _say(scene, "Each step down the scale is ten times more acidic.")
    return len(items)


# ---------------------------------------------------------------------------
# Structure
# ---------------------------------------------------------------------------

def layers(scene, items, layout: str = "ring", unit: str = "km", intro: str = "", whole: str = ""):
    """What something is made of, cut open. Thicknesses are to scale when they can be, and it says so when not."""
    room, n = _room(), len(items)
    ramp = ["#7A4526", "#D44A32", "#FF7F62", "#FFCB1F", "#F4F7F5"] if layout == "ring" else ["#2B4A6B", "#2F86B5", "#7CCBEA", "#4FC68D", "#D79A62", "#7A4526"]
    tones = [_mix(ramp[int(f)], ramp[min(int(f) + 1, len(ramp) - 1)], f - int(f))
             for f in [(i * (len(ramp) - 1) / max(n - 1, 1)) for i in range(n)]]
    sized = all((it.get("value") or 0) > 0 for it in items)
    raw = [it["value"] if sized else 1.0 for it in items]
    pic, notes = room.cut_right(0.5) if _wide() else room.cut_bottom(0.45)
    full = min(pic.w, pic.h * 1.0) if layout == "ring" else pic.h - 0.15
    least = 0.035 if layout == "ring" else 0.09
    share = [r / sum(raw) for r in raw]
    true = sized and min(share) >= least * 0.4
    share = [max(s, least) for s in share]
    share = [s / sum(share) for s in share]
    slot = notes.h / n
    shapes, anchors = [], []
    if layout == "ring":
        radius = min(pic.h / 2, pic.w / 2) * 0.97
        c = pic.center
        r = radius
        for i in range(n):
            shapes.append(Circle(radius=r, stroke_width=0).set_fill(tones[i], 1).move_to(c))
            inner = r - radius * share[i]
            m = (r + max(inner, 0)) / 2 if i < n - 1 else r * 0.35
            a = math.radians(62 - 100 * i / max(n - 1, 1))
            anchors.append(c + m * np.array([math.cos(a), math.sin(a), 0]))
            r = inner
    else:
        w, y = min(pic.w * 0.8, 5.0), pic.y1
        for i in range(n):
            h = full * share[i]
            shapes.append(Rectangle(width=w, height=h, stroke_width=0).set_fill(tones[i], 1).move_to([pic.center[0], y - h / 2, 0]))
            anchors.append(np.array([pic.center[0] + w / 2 - 0.15, y - h / 2, 0]))
            y -= h
    # The whole thing first, then what is inside it.
    edge = shapes[0].copy().set_fill(opacity=0).set_stroke(THEME.muted, 3) if layout == "ring" \
        else VGroup(*shapes).copy().set_fill(opacity=0).set_stroke(THEME.muted, 2)
    before = prop(whole, 2 * radius, width=2 * radius).move_to(shapes[0]) if whole and layout == "ring" else edge
    scene.play(FadeIn(before), run_time=0.5)
    if intro:
        _say(scene, intro)
    for i, it in enumerate(items):
        name = heading(it["label"], 29, _readable(tones[i]) if i else accent(2) if layout == "ring" else accent(1))
        size = _words(f"{_num(it['value'])} {unit}", 23, THEME.muted) if sized else None
        g = VGroup(name, *([size] if size else [])).arrange(DOWN, buff=0.07, aligned_edge=LEFT)
        _within(g, notes.w - 0.55 - _indent(), slot * 0.86)
        g.move_to([notes.x0 + 0.45 + _indent() + g.width / 2, notes.y1 - slot * (i + 0.5), 0])
        lead = _pin(anchors[i], i + 1, [notes.x0 + 0.45, g.get_center()[1]], tones[i])
        shapes[i].set_z_index(i)
        scene.play(FadeIn(shapes[i], scale=0.96 if layout == "ring" else 1, shift=ORIGIN if layout == "ring" else DOWN * 0.15), *([FadeOut(before)] if i == 0 and layout == "ring" else []), run_time=0.55)
        scene.play(Create(lead), FadeIn(g, shift=LEFT * 0.12), run_time=0.45)
        _note(scene, it.get("text"))
    if not sized and layout == "ring":
        _say(scene, "The layers are in the right order, but not drawn to scale.")
    if sized:
        k = max(range(n), key=lambda i: raw[i])
        scene.play(Indicate(shapes[k], scale_factor=1.0, color=tones[k]), run_time=0.4)
        part = 100 * raw[k] / sum(raw)
        _say(scene, f"The thickest layer: {items[k]['label'].lower()}, about {_num(round(part))}% of the way{' to the centre' if layout == 'ring' else ' through'}."
             + ("" if true else " Thin layers are drawn thicker so you can see them."))
    return n


def pyramid(scene, items, intro: str = "", people: bool = True):
    """A few at the top, many at the bottom."""
    room, n = _room(), len(items)
    pic, notes = room.cut_right(0.44) if _wide() else (room, None)
    gap = 0.07
    h = (pic.h - gap * (n - 1)) / n
    base = min(pic.w, pic.h * 1.7)
    cx = pic.center[0]
    apex = 0.2

    def width(f):
        return base * (apex + (1 - apex) * f)

    # The whole shape first, empty, so the opening line has something to point at.
    shell = VGroup()
    for i in range(n):
        top, a, b = pic.y1 - i * (h + gap), width(i / n), width((i + 1) / n)
        shell.add(Polygon([cx - a / 2, top, 0], [cx + a / 2, top, 0], [cx + b / 2, top - h, 0], [cx - b / 2, top - h, 0],
                          stroke_width=2, color=THEME.muted).set_fill(THEME.muted, 0.08))
    scene.play(LaggedStart(*[Create(t) for t in shell], lag_ratio=0.15), run_time=0.8)
    if intro:
        _say(scene, intro)
    for i, it in enumerate(items):
        top, bot = pic.y1 - i * (h + gap), pic.y1 - i * (h + gap) - h
        f0, f1 = i / n, (i + 1) / n
        a, b = width(f0), width(f1)
        tier = Polygon([cx - a / 2, top, 0], [cx + a / 2, top, 0], [cx + b / 2, bot, 0], [cx - b / 2, bot, 0], stroke_width=0)
        tone = _mix(accent(0), accent(1), i / max(n - 1, 1))
        tier.set_fill(tone, 1)
        size = min(h * 0.62, 0.8)
        art = it.get("prop") or "person"
        count = 1 if not people else max(1, int((a * 0.92) / (size * 0.72))) if i else 1
        crowd = VGroup(*[prop(art, size, width=size) for _ in range(min(count, 9))]).arrange(RIGHT, buff=size * 0.16)
        _within(crowd, a * 0.86).move_to([cx, (top + bot) / 2, 0])
        for c in crowd:
            c.set_fill(_mix(tone, "#0E1F21", 0.72))
        scene.play(FadeIn(tier), FadeOut(shell[i]), run_time=0.4)
        scene.play(LaggedStart(*[FadeIn(c, scale=0.7) for c in crowd], lag_ratio=0.08), run_time=0.4)
        name = heading(it["label"], 28, tone)
        if notes:
            _within(name, notes.w - 0.5).move_to([notes.x0 + 0.4 + name.width / 2, (top + bot) / 2, 0])
            lead = Line([cx + (a + b) / 4 + 0.1, (top + bot) / 2, 0], [notes.x0 + 0.25, (top + bot) / 2, 0], stroke_width=2, color=THEME.muted)
            scene.play(FadeIn(name, shift=LEFT * 0.1), Create(lead), run_time=0.35)
        else:
            crowd.generate_target()
            crowd.target.scale(0.62).move_to([cx, (top + bot) / 2 + h * 0.18, 0])
            _within(name, a * 0.95, h * 0.34).set_color(_on(tone)).move_to([cx, bot + h * 0.24, 0])
            scene.play(MoveToTarget(crowd), FadeIn(name), run_time=0.35)
        _note(scene, it.get("text"))
    return n


def causes(scene, items, intro: str = ""):
    """Long-term causes pile up; the last cause is the spark; the final item is what it sets off."""
    room = _room()
    *load, spark, event = items
    n = len(load)
    wide = _wide()
    size_h = min(0.95, (room.h - 0.9) / max(n, 3)) if wide else 0.95
    bw = min(4.2, room.w * 0.5)
    cx = room.center[0] + (0.6 if wide else 0)
    floor_y = room.y0 + 0.15
    floor = Line([room.x0, floor_y, 0], [room.x1, floor_y, 0], stroke_width=4, color=_mix(THEME.background, THEME.ink, 0.4))
    scene.play(Create(floor), run_time=0.4)
    if intro:
        _say(scene, intro)
    pile = VGroup()
    for i, it in enumerate(load):
        tone = [accent(1), accent(3), accent(2), "#B99AE0", accent(0)][i % 5]
        crate = RoundedRectangle(width=bw * (1 - 0.06 * i), height=size_h * 0.92, corner_radius=0.12, stroke_width=0).set_fill(tone, 1)
        art = prop(it["prop"], size_h * 0.62, width=0.8) if it.get("prop") and it["prop"] != "token" else None
        word = _within(heading(it["label"], 28, _on(tone)), crate.width - (1.5 if art is not None else 0.5))
        face = VGroup(*([art] if art is not None else []), word).arrange(RIGHT, buff=0.22).move_to(crate)
        g = VGroup(crate, face)
        y = floor_y + size_h * (i + 0.5)
        g.move_to([cx, room.y1 + 1.2, 0])
        g.set_opacity(0)
        scene.add(g)
        g.set_opacity(1)
        g.move_to([cx, min(room.y1 - 0.2, y + 1.6), 0])
        scene.play(FadeIn(g, run_time=0.25))
        scene.play(g.animate(rate_func=rate_functions.ease_out_bounce).move_to([cx, y, 0]), run_time=0.7)
        pile.add(g)
        if it.get("text"):
            _say(scene, it["text"])
    top = floor_y + size_h * n
    start = np.array([room.x0 + 0.5, floor_y + 0.12, 0])
    end = np.array([cx - bw / 2, floor_y + size_h * 0.45, 0])
    fuse = ArcBetweenPoints(start, end, angle=-0.7, stroke_width=6, color="#D79A62")
    match = prop("fire", 0.7).move_to(start + UP * 0.35)
    word = _within(heading(spark["label"], 27, accent(0)), cx - bw / 2 - room.x0 - 0.2 if wide else room.w * 0.42)
    word.move_to([room.x0 + 0.1 + word.width / 2, start[1] + 1.15, 0])
    if not wide:
        word.move_to([room.x0 + word.width / 2, top + 0.6, 0])
    scene.play(Create(fuse), FadeIn(match, scale=0.5), FadeIn(word), run_time=0.7)
    if spark.get("text"):
        _say(scene, spark["text"])
    burn = prop("fire", 0.5)
    burn.move_to(start)
    scene.play(MoveAlongPath(burn, fuse), run_time=1.3, rate_func=linear)
    boom = VGroup(*[Polygon(*[np.array([cx, floor_y + size_h * n / 2, 0]) + (r if k % 2 else r * 0.62) * np.array([math.cos(k * PI / 11), math.sin(k * PI / 11) * 0.8, 0])
                              for k in range(22)], stroke_width=0).set_fill(c, 1) for r, c in ((3.1 if wide else 2.9, "#D44A32"), (2.45, "#FF8A70"), (1.8, "#FFCB1F"))])
    s = min(1.0, room.h / boom.height)
    boom.scale(s)
    boom.move_to([cx, max(boom.height / 2 + room.y0, floor_y + size_h * n / 2), 0])
    name = _within(_label(event["label"], 16, 2, 40, "#0E1F21", bold=True), boom[2].width * 0.58, boom[2].height * 0.5).move_to(boom)
    scene.play(FadeOut(burn), FadeOut(fuse), FadeOut(match), *([] if wide else [FadeOut(word)]), pile.animate.set_opacity(0), FadeIn(boom, scale=0.2), run_time=0.45, rate_func=rate_functions.ease_out_back)
    scene.play(FadeIn(name, scale=0.8), run_time=0.35)
    if event.get("text"):
        _say(scene, event["text"])
    _say(scene, "The spark set it off. The pile is why it was so big.")
    return n


# ---------------------------------------------------------------------------
# Number
# ---------------------------------------------------------------------------

def numberline(scene, start: int, moves, intro: str = ""):
    """Adding and taking away as steps along a line that carries on past zero."""
    room = _room()
    stops = [start]
    for m in moves:
        stops.append(stops[-1] + m)
    lo, hi = min(stops + [0]) - 1, max(stops + [0]) + 1
    x0, x1, y = room.x0 + 0.4, room.x1 - 0.4, room.center[1] - 0.5
    every = 1 if hi - lo <= (20 if _wide() else 12) else 5 if hi - lo <= 60 else 10

    def x(v):
        return x0 + (x1 - x0) * (v - lo) / (hi - lo)

    cold = Rectangle(width=x(0) - x(lo), height=0.5, stroke_width=0).set_fill(accent(1), 0.18).move_to([(x(lo) + x(0)) / 2, y, 0])
    line = Line([x0 - 0.2, y, 0], [x1 + 0.2, y, 0], stroke_width=4, color=THEME.ink)
    ticks = VGroup()
    for v in range(lo, hi + 1):
        ticks.add(Line([x(v), y - 0.1, 0], [x(v), y + 0.1, 0], stroke_width=2, color=THEME.ink))
        if v % every == 0:
            ticks.add(_words(str(v).replace("-", "−"), 25 if hi - lo < 16 else 21, accent(0) if v == 0 else accent(1) if v < 0 else THEME.ink).move_to([x(v), y - 0.42, 0]))
    scene.play(FadeIn(cold), Create(line), FadeIn(ticks), run_time=1.0)
    if lo < -1:
        below = _words("below zero", 22, accent(1)).move_to([(x(lo) + x(0)) / 2, y - 0.85, 0])
        scene.play(FadeIn(below), run_time=0.3)
    if intro:
        _say(scene, intro)
    who = prop("runner", 0.95)
    who.move_to([x(start), y + 0.12 + who.height / 2, 0])
    sums = heading(str(start).replace("-", "−"), 44).move_to([room.center[0], room.y1 - 0.4, 0])
    scene.play(FadeIn(who, shift=DOWN * 0.3), FadeIn(sums), run_time=0.5)
    text, here = str(start).replace("-", "−"), start
    for m in moves:
        way = 1 if m > 0 else -1
        if (way < 0) != getattr(who, "flipped", False):
            who.flip()
            who.flipped = way < 0
        text += f" {'+' if m > 0 else '−'} {abs(m)}"
        new = heading(text, 44).move_to(sums)
        scene.play(FadeOut(sums), FadeIn(new), run_time=0.3)
        sums = new
        scene.caption(f"{'Add' if m > 0 else 'Take away'} {abs(m)}: move {abs(m)} to the {'right' if m > 0 else 'left'}.")
        hops = abs(m) if abs(m) <= 10 else 1
        size = m / hops
        count = None
        for k in range(hops):
            a, b = here + size * k, here + size * (k + 1)
            path = ArcBetweenPoints(who.get_center(), [x(b), who.get_center()[1], 0], angle=-way * 1.7)
            mark = ArcBetweenPoints([x(a), y + 0.1, 0], [x(b), y + 0.1, 0], angle=-way * 1.7, stroke_width=4, color=accent(2))
            tick = heading(str(k + 1 if hops > 1 else abs(m)), 24, accent(2)).move_to([x((a + b) / 2), y + 1.55, 0])
            scene.play(MoveAlongPath(who, path), Create(mark), FadeIn(tick), *([FadeOut(count)] if count else []), run_time=0.42 if hops > 1 else 1.2)
            count = tick
            if b == 0 and k < hops - 1:
                scene.play(Flash([x(0), y, 0], color=accent(0), flash_radius=0.35), run_time=0.5)
                scene.caption("At zero, keep going: the numbers carry on below it.")
        scene.play(FadeOut(count), run_time=0.2)
        here += m
    done = heading(text + " = " + str(here).replace("-", "−"), 44, accent(0)).move_to(sums)
    ring = Circle(radius=0.3, color=accent(0), stroke_width=6).move_to([x(here), y - 0.42, 0])
    scene.play(FadeOut(sums), FadeIn(done), Create(ring), run_time=0.6)
    _say(scene, f"You land on {str(here).replace('-', '−')}.")
    return here


def mean(scene, values, name: str = "", intro: str = ""):
    """The mean as levelling off: what is above the line exactly fills what is below it."""
    room, n = _room(), len(values)
    m = sum(values) / n
    y0, top = room.y0 + 0.45, max(values)
    unit = min((room.h - 1.1) / top, 0.75)
    slot = min(room.w / n, 1.7)
    x0 = room.center[0] - slot * n / 2
    w = slot * 0.7

    def block(i, a, b, color):
        r = Rectangle(width=w, height=max((b - a) * unit, 1e-3), stroke_width=0).set_fill(color, 1)
        return r.move_to([x0 + slot * (i + 0.5), y0 + (a + b) / 2 * unit, 0])

    floor = Line([x0 - 0.3, y0, 0], [x0 + slot * n + 0.3, y0, 0], stroke_width=4, color=THEME.muted)
    low = [block(i, 0, min(v, m), accent(1)) for i, v in enumerate(values)]
    tags = [heading(_num(v), 30).move_to([x0 + slot * (i + 0.5), y0 + v * unit + 0.27, 0]) for i, v in enumerate(values)]
    # Which piece goes where: worked out once, greedily, so the pieces fit exactly.
    over = [[i, v - m, m] for i, v in enumerate(values) if v > m + 1e-9]
    under = [[i, m - v, v] for i, v in enumerate(values) if v < m - 1e-9]
    pieces = []
    for o in over:
        while o[1] > 1e-9:
            u = next(q for q in under if q[1] > 1e-9)
            t = min(o[1], u[1])
            pieces.append((block(o[0], o[2], o[2] + t, accent(1)), block(u[0], u[2], u[2] + t, accent(2))))
            o[1] -= t
            o[2] += t
            u[1] -= t
            u[2] += t
    cuts = VGroup(*[Line([x0 + slot * (i + 0.5) - w / 2, y0 + k * unit, 0], [x0 + slot * (i + 0.5) + w / 2, y0 + k * unit, 0], stroke_width=2, color=THEME.background)
                    for i, v in enumerate(values) for k in range(1, int(v) + (0 if v == int(v) else 1)) if top <= 15])
    scene.play(Create(floor), run_time=0.3)
    scene.play(LaggedStart(*[FadeIn(VGroup(low[i], *[p for p, q in pieces if abs(p.get_center()[0] - low[i].get_center()[0]) < 1e-3]), shift=UP * 0.2) for i in range(n)], lag_ratio=0.15),
               FadeIn(cuts), *[FadeIn(t) for t in tags], run_time=1.0)
    _say(scene, intro or "These are all different. What if they were shared out equally?")
    level = DashedLine([x0 - 0.3, y0 + m * unit, 0], [x0 + slot * n + 0.3, y0 + m * unit, 0], stroke_width=5, color=accent(0)).set_z_index(5)
    scene.play(Create(level), FadeOut(cuts), *[p.animate.set_fill(accent(2), 1) for p, _ in pieces], run_time=0.8)
    if pieces:
        _say(scene, "Some stick out above the line. Some fall short of it.")
        scene.caption("Move the extra into the gaps.")
        scene.play(*[FadeOut(t) for t in tags], run_time=0.3)
        for p, q in pieces:
            scene.play(p.animate(path_arc=-0.6 if q.get_center()[0] > p.get_center()[0] else 0.6).move_to(q), run_time=0.8, rate_func=SMOOTH)
    total = "+".join(_num(v) for v in values)
    sums = tex(r"\frac{" + total + "}{" + str(n) + "} = " + _num(m), font_size=44)
    sums.move_to([room.center[0], room.y1 - 0.5, 0])
    _within(sums, room.w * 0.9, 1.0)
    answer = heading(_num(m), 34, accent(0)).next_to(level, RIGHT, buff=0.15)
    if answer.get_right()[0] > room.x1:
        answer.next_to(level, UP, buff=0.1)
    scene.play(FadeIn(answer), Write(sums), run_time=0.9)
    _say(scene, f"It fits exactly: the mean is {_num(m)}, the level everyone would have.")
    return m


def triangle(scene, a: float, b: float, intro: str = ""):
    """Tear off the corners and they make a straight line, for this triangle and as it changes."""
    room = _room()
    pic, notes = room.cut_right(0.44) if _wide() else room.cut_bottom(0.42)
    tones = [accent(0), accent(1), accent(2)]
    A, B = ValueTracker(a), ValueTracker(b)
    w = min(pic.w * 0.92, 5.6)

    def corners():
        ra, rb = math.radians(A.get_value()), math.radians(B.get_value())
        # Base length 1; the apex follows from the two base angles.
        t = math.sin(rb) / math.sin(ra + rb)
        p, q, r = np.zeros(3), np.array([1.0, 0, 0]), np.array([t * math.cos(ra), t * math.sin(ra), 0])
        xs, ys = [0, 1, r[0]], [0, 0, r[1]]
        s = min(w / (max(xs) - min(xs)), pic.h * 0.86 / max(ys))
        off = pic.center - s * np.array([(max(xs) + min(xs)) / 2, max(ys) / 2, 0])
        return [off + s * v for v in (p, q, r)]

    def sizes():
        x, y = A.get_value(), B.get_value()
        return [x, y, 180 - x - y]

    def wedges(rad=0.62):
        p, q, r = corners()
        ra, rb, rc = [math.radians(s) for s in sizes()]
        starts = [0.0, PI - rb, PI + ra]
        return [(c, st, an) for c, st, an in zip((p, q, r), starts, (ra, rb, rc))]

    def shape():
        g = VGroup(Polygon(*corners(), stroke_width=6, color=THEME.ink).set_fill(_mix(THEME.background, THEME.ink, 0.1), 1))
        for (c, st, an), tone in zip(wedges(), tones):
            g.add(Sector(radius=0.62, start_angle=st, angle=an, stroke_width=0).set_fill(tone, 1).shift(c))
        return g

    shape_ = live(shape)
    scene.play(FadeIn(shape_), run_time=0.8)
    _say(scene, intro or "Any triangle has three corners. Tear them off and put them together.")
    hub = np.array([notes.center[0], notes.center[1] - 0.35, 0])
    R = min(1.35, notes.w / 2 - 0.1, notes.h * 0.45)
    base = Line(hub + LEFT * (R + 0.35), hub + RIGHT * (R + 0.35), stroke_width=5, color=THEME.ink)
    scene.play(Create(base), run_time=0.4)
    go = [ValueTracker(0.0) for _ in range(3)]
    order = [0, 2, 1]                       # a, then the top, then b: the order they sit along the line

    def torn(i):
        c, st, an = wedges()[i]
        s = sizes()
        ends = {0: 0.0, 2: math.radians(s[0]), 1: math.radians(s[0] + s[2])}
        f = SMOOTH(go[i].get_value())
        turn = (ends[i] - st + PI) % (2 * PI) - PI
        r = 0.62 + (R - 0.62) * f
        return Sector(radius=r, start_angle=st + turn * f, angle=an, stroke_width=0).set_fill(tones[i], 1).shift(c + (hub - c) * f)

    parts = [live(lambda i=i: torn(i)) for i in range(3)]
    for i in order:
        scene.add(parts[i])
        scene.play(go[i].animate.set_value(1), run_time=1.1, rate_func=linear)

    def readout():
        s = [round(v) for v in sizes()]
        s[2] = 180 - s[0] - s[1]
        g = VGroup()
        for i in order:
            g.add(Digits.line(f"{s[i]}°", 34, tones[i]))
            g.add(Digits.line("+" if i != 1 else "=", 34, THEME.ink))
        g.add(Digits.line("180°", 34, THEME.ink))
        g.arrange(RIGHT, buff=0.14)
        for m_ in g:
            m_.align_to(g, DOWN)
        return _within(g, notes.w).move_to(hub + DOWN * 0.55)

    total = live(readout)
    scene.play(FadeIn(total), run_time=0.4)
    _say(scene, "They make a straight line, and a straight line is 180°.")
    scene.caption("Change the triangle: the corners change, the total never does.")
    for x, y in ((80, 40), (35, 100), (a, b)):
        scene.play(A.animate.set_value(x), B.animate.set_value(y), run_time=1.7, rate_func=SINE)
    _hold(scene, 0.8)
    return 180 - a - b


def bits(scene, value: int, intro: str = ""):
    """A number as lamps worth 1, 2, 4, 8…: which ones have to be on?"""
    room = _room()
    k = max(4, value.bit_length())
    worth = [2 ** i for i in range(k - 1, -1, -1)]
    slot = min(room.w / k, 1.9)
    x0 = room.center[0] - slot * k / 2
    y = room.center[1] + 0.35
    size = min(slot * 0.72, 1.35)
    off, on = _mix(THEME.background, THEME.ink, 0.2), accent(0)
    lamps, tops, digits = [], VGroup(), []
    for i, v in enumerate(worth):
        c = np.array([x0 + slot * (i + 0.5), y, 0])
        glow = Circle(radius=size * 0.62, stroke_width=0).set_fill(on, 0).move_to(c)
        lamp = Circle(radius=size * 0.42, stroke_width=0).set_fill(off, 1).move_to(c)
        cap = Rectangle(width=size * 0.36, height=size * 0.2, stroke_width=0).set_fill(THEME.muted, 1).move_to(c + DOWN * size * 0.48)
        lamps.append((glow, lamp, cap))
        tops.add(heading(str(v), 32).move_to(c + UP * (size * 0.62 + 0.3)))
        digits.append(heading("0", 42, THEME.muted).move_to(c + DOWN * (size * 0.6 + 0.45)))
    scene.play(LaggedStart(*[FadeIn(VGroup(*l), tops[i], shift=UP * 0.15) for i, l in reversed(list(enumerate(lamps)))], lag_ratio=0.15), run_time=1.2)
    _say(scene, intro or f"Each lamp is worth twice the one on its right. Make {value}.")
    left = value
    note = heading(f"{left} to make", 32, accent(1)).move_to([room.center[0], room.y0 + 0.2, 0])
    scene.play(FadeIn(note), run_time=0.3)
    for i, v in enumerate(worth):
        fits = v <= left
        scene.caption(f"Does {v} fit into {left}? " + (f"Yes. {left - v} left." if fits else "No, leave it off."))
        glow, lamp, _ = lamps[i]
        if fits:
            left -= v
            new = heading("1", 42, on).move_to(digits[i])
            fresh = heading(f"{left} to make" if left else "done", 32, accent(1)).move_to(note)
            scene.play(glow.animate.set_fill(on, 0.28), lamp.animate.set_fill(on, 1), FadeIn(new), FadeOut(note), FadeIn(fresh), run_time=0.5)
            digits[i], note = new, fresh
        else:
            scene.play(FadeIn(digits[i]), Indicate(tops[i], color=THEME.muted, scale_factor=1.05), run_time=0.5)
        _hold(scene, 0.9)
    used = " + ".join(str(v) for v in worth if value & v) or "0"
    sums = heading(f"{used} = {value}", 34, accent(0)).move_to(note)
    scene.play(FadeOut(note), FadeIn(_within(sums, room.w)), run_time=0.4)
    code = format(value, "b").zfill(k)
    _say(scene, f"So {value} in binary is {code.lstrip('0') or '0'}: 1 means on, 0 means off.")
    return code


def percent(scene, amount: float, part: float, intro: str = ""):
    """A share of an amount, found from ten equal pieces."""
    room = _room()
    w = min(room.w, 11.5)
    x0, y, h = room.center[0] - w / 2, room.y1 - room.h * 0.36, min(1.25, room.h * 0.24)
    cell = w / 10
    dim = _mix(THEME.background, THEME.ink, 0.18)
    tenth, one = amount / 10, amount / 100
    bar = Rectangle(width=w, height=h, stroke_width=0).set_fill(dim, 1).move_to([room.center[0], y, 0])
    ends = VGroup(_words("0%", 24, THEME.muted).move_to([x0, y - h / 2 - 0.3, 0]), _words("100%", 24, THEME.muted).move_to([x0 + w, y - h / 2 - 0.3, 0]))
    _within(ends, room.w)
    whole = heading(_num(amount), 36).move_to([room.center[0], y + h / 2 + 0.4, 0])
    scene.play(FadeIn(bar), FadeIn(ends), FadeIn(whole), run_time=0.6)
    _say(scene, intro or f"This whole bar is {_num(amount)}. That is 100%.")
    cuts = VGroup(*[Line([x0 + cell * k, y - h / 2, 0], [x0 + cell * k, y + h / 2, 0], stroke_width=4, color=THEME.background) for k in range(1, 10)])
    scene.play(LaggedStart(*[Create(c) for c in cuts], lag_ratio=0.06), run_time=0.7)
    tags = VGroup(*[_within(_words(_num(tenth), 24), cell * 0.8).move_to([x0 + cell * (k + 0.5), y, 0]) for k in range(10)])
    scene.play(FadeIn(tags), run_time=0.4)
    _say(scene, f"Cut it into ten equal pieces. Each piece is 10%, and {_num(amount)} ÷ 10 = {_num(tenth)}.")
    tens, rest = int(part // 10), part - 10 * int(part // 10)
    fills = VGroup(*[Rectangle(width=cell, height=h, stroke_width=0).set_fill(accent(0), 1).move_to([x0 + cell * (k + 0.5), y, 0]) for k in range(tens)])
    if rest:
        fills.add(Rectangle(width=cell * rest / 10, height=h, stroke_width=0).set_fill(accent(1), 1).move_to([x0 + cell * (tens + rest / 20), y, 0]))
    cuts.set_z_index(3)
    tags.set_z_index(4)
    scene.play(LaggedStart(*[FadeIn(f) for f in fills], lag_ratio=0.25), *[tags[k].animate.set_color("#0E1F21") for k in range(tens)], *([FadeOut(tags[tens])] if rest else []), run_time=0.9)
    mark = heading(f"{_num(part)}%", 30, accent(0)).move_to([x0 + cell * part / 10, y - h / 2 - 0.78, 0])
    tick = Line([x0 + cell * part / 10, y - h / 2, 0], [x0 + cell * part / 10, y - h / 2 - 0.5, 0], stroke_width=4, color=accent(0))
    scene.play(FadeIn(mark), Create(tick), run_time=0.4)
    steps = []
    if tens:
        steps.append((f"{tens * 10}% = {tens} × {_num(tenth)} = {_num(tens * tenth)}", f"{tens * 10}% is {tens} of those pieces."))
    if rest == 5:
        steps.append((f"5% = half of {_num(tenth)} = {_num(tenth / 2)}", "5% is half of one piece."))
    elif rest:
        steps.append((f"{_num(rest)}% = {_num(rest)} × {_num(one)} = {_num(rest * one)}", f"1% is a tenth of one piece: {_num(one)}. Take {_num(rest)} of them."))
    if len(steps) == 2:
        steps.append((f"{_num(tens * tenth)} + {_num(rest * one)} = {_num(amount * part / 100)}", "Put them together."))
    y -= h / 2 + 1.15
    gap = min(0.68, (y - room.y0) / max(len(steps), 1))
    for i, (sums, line) in enumerate(steps):
        t = _within(heading(sums, 32, accent(0) if i == len(steps) - 1 else THEME.ink), room.w, gap * 0.8).move_to([room.center[0], y - gap * (i + 0.5), 0])
        scene.play(FadeIn(t, shift=UP * 0.1), run_time=0.35)
        _say(scene, line)
    _say(scene, f"So {_num(part)}% of {_num(amount)} is {_num(amount * part / 100)}.")
    return amount * part / 100


def place(scene, value: int, intro: str = ""):
    """What each digit is worth, in blocks of a hundred, ten and one."""
    room = _room()
    digits = [int(ch) for ch in str(value)]
    k = len(digits)
    names = ["Hundreds", "Tens", "Ones"][-k:]
    tones = [accent(2), accent(1), accent(0)][-k:]
    shares = {3: [0.5, 0.29, 0.21], 2: [0.55, 0.45], 1: [1.0]}[k]
    foot = room.y0 + 0.55
    top = room.y1 - 1.75
    u = min(0.21, (top - foot) / 10.0 if _wide() else 0.16)
    if k == 3:      # up to nine hundred-squares: three to a row
        u = min(u, room.w * shares[0] * 0.92 / 31.5, (top - foot) / (10.6 * max(1, math.ceil(digits[0] / 3))))
    if k >= 2:
        u = min(u, room.w * shares[-2] * 0.9 / 19)      # nine rods side by side
    x = room.x0
    cols = []
    for d, name, tone, share in zip(digits, names, tones, shares):
        w = room.w * share
        cols.append((d, name, tone, x, w))
        x += w
    heads = [VGroup(heading(str(d), 64, tone), _words(name, 25, THEME.muted)).arrange(DOWN, buff=0.14).move_to([x0 + w / 2, room.y1 - 0.75, 0]) for d, name, tone, x0, w in cols]
    scene.play(LaggedStart(*[FadeIn(q[0], shift=DOWN * 0.2) for q in heads], lag_ratio=0.2), run_time=0.6)
    _say(scene, intro or f"{value} has {k} digits. What each one is worth depends on where it stands.")

    def block(cols_, rows_, tone):
        g = VGroup(Rectangle(width=u * cols_, height=u * rows_, stroke_width=0).set_fill(tone, 1))
        for i in range(1, cols_):
            g.add(Line([u * (i - cols_ / 2), -u * rows_ / 2, 0], [u * (i - cols_ / 2), u * rows_ / 2, 0], stroke_width=1.2, color=THEME.background))
        for j in range(1, rows_):
            g.add(Line([-u * cols_ / 2, u * (j - rows_ / 2), 0], [u * cols_ / 2, u * (j - rows_ / 2), 0], stroke_width=1.2, color=THEME.background))
        return g

    tall = 10.6 * (max(1, math.ceil(digits[0] / 3)) if k == 3 else 1) * u
    under = max(room.y0 + 0.2, top - tall - 0.45)
    worths = []
    for (d, name, tone, x0, w), head in zip(cols, heads):
        size = {"Hundreds": (10, 10), "Tens": (1, 10), "Ones": (1, 1)}[name]
        per = 3 if name == "Hundreds" else 9 if name == "Tens" else 3
        pieces = VGroup(*[block(*size, tone) for _ in range(d)])
        for i, p in enumerate(pieces):
            r, q = divmod(i, per)
            in_row = min(per, d - r * per)
            step = u * (size[0] + (0.6 if name == "Hundreds" else 1.1))
            p.move_to([x0 + w / 2 + (q - (in_row - 1) / 2) * step, top - u * size[1] / 2 - r * u * (size[1] + 0.6), 0])
        scene.play(FadeIn(head[1]), *([LaggedStart(*[FadeIn(p, scale=0.7) for p in pieces], lag_ratio=0.12)] if d else []), run_time=0.8)
        unit = {"Hundreds": 100, "Tens": 10, "Ones": 1}[name]
        worths.append(d * unit)
        tag = heading(str(d * unit), 34, tone).move_to([x0 + w / 2, under, 0])
        scene.play(FadeIn(tag), run_time=0.3)
        one = name[:-1].lower()
        _say(scene, f"No {name.lower()}. The 0 keeps the place, so the other digits stay where they are." if not d
             else f"The {d} stands for {d} {name.lower() if d > 1 else one}" + (f": {d * unit}." if unit > 1 else "."))
    _say(scene, f"{' + '.join(str(v) for v in worths if v)} = {value}." if sum(1 for v in worths if v) > 1 else f"Together they make {value}.")
    return value


def search(scene, count: int, place: int, intro: str = ""):
    """The same list, the same target: one looks at every card, one halves the list each time."""
    room = _room()
    vals, v = [], 2
    for i in range(count):
        v += 2 + (i * 7) % 5
        vals.append(v)
    goal = place - 1
    slot = room.w / count
    lanes = [room.y1 - room.h * 0.27, room.y1 - room.h * 0.75]
    cards = []
    for j, (y, name) in enumerate(zip(lanes, ("One by one", "Halve it each time"))):
        row = VGroup()
        for i, q in enumerate(vals):
            r = RoundedRectangle(width=slot * 0.88, height=min(0.85, slot * 1.25), corner_radius=0.06, stroke_width=0)
            r.set_fill(_mix(THEME.background, THEME.ink, 0.2), 1).move_to([room.x0 + slot * (i + 0.5), y, 0])
            t = _within(_words(str(q), 24), slot * 0.7).move_to(r)
            row.add(VGroup(r, t))
        cards.append(row)
        tag = heading(name, 27, accent(1 + j)).move_to([0, y + 0.72, 0])
        tag.move_to([room.x0 + tag.width / 2, y + 0.75, 0])
        scene.play(FadeIn(tag), LaggedStart(*[FadeIn(c) for c in row], lag_ratio=0.03), run_time=0.6)
    _say(scene, intro or f"A sorted list of {count} numbers. Find {vals[goal]}.")
    scene.caption(f"Looking for {vals[goal]}.")
    lo, hi = 0, count - 1
    counts = [0, 0]
    tallies = [None, None]
    found = [False, False]

    def tally(j):
        t = heading(f"{counts[j]} look{'s' if counts[j] != 1 else ''}" + (" ✓" if found[j] and False else ""), 28, accent(0) if found[j] else THEME.ink)
        t.move_to([room.x1 - t.width / 2, lanes[j] + 0.75, 0])
        old, tallies[j] = tallies[j], t
        return [FadeIn(t)] + ([FadeOut(old)] if old else [])

    k = 0
    dim = _mix(THEME.background, THEME.ink, 0.07)
    while not all(found):
        anims = []
        if not found[0]:
            counts[0] += 1
            hit = k == goal
            found[0] = hit
            anims.append(cards[0][k][0].animate.set_fill(accent(0) if hit else dim, 1))
            if hit:
                anims.append(cards[0][k][1].animate.set_color("#0E1F21"))
            anims += tally(0)
        if not found[1]:
            mid = (lo + hi) // 2
            counts[1] += 1
            found[1] = mid == goal
            anims.append(cards[1][mid][0].animate.set_fill(accent(0) if found[1] else accent(2), 1))
            anims.append(cards[1][mid][1].animate.set_color("#0E1F21"))
            anims += tally(1)
        slow = 0.55 if not found[1] or counts[0] <= counts[1] else 0.22
        scene.play(*anims, run_time=slow)
        if not found[1]:
            gone = range(lo, mid + 1) if vals[mid] < vals[goal] else range(mid, hi + 1)
            scene.caption(f"{vals[mid]} is too {'small' if vals[mid] < vals[goal] else 'big'}: throw that half away.")
            scene.play(*[cards[1][i].animate.set_opacity(0.18) for i in gone], run_time=0.5)
            lo, hi = (mid + 1, hi) if vals[mid] < vals[goal] else (lo, mid - 1)
            _hold(scene, 0.5)
        k += 1
    _say(scene, f"One by one took {counts[0]} look{'s' if counts[0] != 1 else ''}. Halving took {counts[1]}.")
    big = 1_000_000
    _say(scene, f"In a sorted list of a million, halving never needs more than {math.ceil(math.log2(big + 1))} looks.")
    return counts


def cipher(scene, message: str, shift: int, intro: str = ""):
    """Every letter slides along the alphabet by a secret number; sliding back undoes it."""
    room = _room()
    abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    slot = room.w / 26
    y = room.center[1] - 0.15
    fixed, moving = VGroup(), VGroup()
    for i, ch in enumerate(abc):
        fixed.add(_words(ch, 25 if _wide() else 18).move_to([room.x0 + slot * (i + 0.5), y + 0.32, 0]))
        moving.add(_words(ch, 25 if _wide() else 18, accent(2)).move_to([room.x0 + slot * (i + 0.5), y - 0.32, 0]))
    size = min(room.w / max(len(message), 6), 1.0)

    def tiles(word, yy, tone):
        g = VGroup()
        for i, ch in enumerate(word):
            r = RoundedRectangle(width=size * 0.86, height=size * 0.86, corner_radius=0.1, stroke_width=0).set_fill(tone, 1)
            g.add(VGroup(r, heading(ch, int(40 * size), _on(tone))).move_to([(i - (len(word) - 1) / 2) * size, yy, 0]))
        return g

    plain = tiles(message, room.y1 - 0.4, accent(1))
    secret_word = "".join(abc[(abc.index(c) + shift) % 26] for c in message)
    secret = tiles(secret_word, room.y0 + 0.62, accent(2))
    scene.play(LaggedStart(*[FadeIn(t, shift=DOWN * 0.15) for t in plain], lag_ratio=0.1), run_time=0.7)
    _say(scene, intro or f"Send {message} so that nobody else can read it.")
    scene.play(FadeIn(fixed), FadeIn(moving), run_time=0.5)
    scene.caption(f"The key is {shift}. Slide the alphabet along by {shift}.")
    wrap = [moving[(i + shift) % 26].animate(path_arc=0 if i + shift < 26 else 0.9).move_to([room.x0 + slot * (i + 0.5), y - 0.32, 0]) for i in range(26)]
    scene.play(*wrap, run_time=1.4, rate_func=SMOOTH)
    _hold(scene, 0.8)
    for i, ch in enumerate(message):
        k = abc.index(ch)
        beam = RoundedRectangle(width=slot * 0.96, height=1.22, corner_radius=0.08, stroke_width=4, color=accent(0)).move_to([room.x0 + slot * (k + 0.5), y, 0])
        if i == 0:
            scene.caption(f"{ch} sits above {secret_word[0]}, so {ch} becomes {secret_word[0]}.")
        elif i == 1:
            scene.caption("Do the same for every letter.")
        scene.play(FadeIn(beam), Indicate(plain[i], color=accent(0), scale_factor=1.06), run_time=0.35)
        scene.play(FadeIn(secret[i], target_position=beam.get_center() + DOWN * 0.3, scale=0.5), FadeOut(beam), run_time=0.45)
    _say(scene, f"Anyone who steals the message sees only {secret_word}.")
    scene.caption("Whoever knows the key slides back and reads it.")
    back = [moving[i].animate(path_arc=0 if i >= shift else -0.9).move_to([room.x0 + slot * (i + 0.5), y - 0.32, 0]) for i in range(26)]
    read = tiles(message, room.y0 + 0.62, accent(3))
    scene.play(*back, run_time=1.0, rate_func=SMOOTH)
    scene.play(FadeOut(secret), FadeIn(read), run_time=0.6)
    _hold(scene, 1.0)
    _say(scene, "This cipher has only 25 keys, so it is easy to break. Real ones have more keys than anyone could ever try.")
    return secret_word


def loop(scene, times: int, item: str = "star", intro: str = ""):
    """A short program running: the same two lines, again and again, until the count is reached."""
    room = _room()
    code_box, stage = room.cut_right(0.52) if _wide() else room.cut_bottom(0.5)
    _within_box = _panel(Box(code_box.x0, code_box.center[1] - 1.55, code_box.x1, code_box.center[1] + 1.55))
    mono = {"font": "Consolas"} if mk.sys.platform == "win32" else {"font": "DejaVu Sans Mono"}
    lines = [f"repeat {times} times:", f"    draw {'an' if item[0] in 'aeiou' else 'a'} {item}", "stop"]
    rows = VGroup()
    for i, t in enumerate(lines):
        m = Text(t.strip(), font_size=32, color=THEME.ink, **mono)
        _within(m, code_box.w - 1.6)
        m.move_to([code_box.x0 + 0.5 + (0.6 if t.startswith(" ") else 0) + m.width / 2, code_box.center[1] + 0.95 - 0.95 * i, 0])
        rows.add(m)
    bar = RoundedRectangle(width=code_box.w - 0.3, height=0.72, corner_radius=0.1, stroke_width=0).set_fill(accent(1), 0.35)
    bar.move_to([code_box.center[0], rows[0].get_center()[1], 0])
    scene.play(FadeIn(_within_box), LaggedStart(*[FadeIn(r, shift=RIGHT * 0.15) for r in rows], lag_ratio=0.2), run_time=0.8)
    _say(scene, intro or f"We want {times} {item}s. Do we have to write the instruction {times} times?")
    cols = math.ceil(math.sqrt(times * stage.w / stage.h)) if times > 3 else times
    r_ = math.ceil(times / cols)
    cell = min(stage.w / cols, (stage.h - 0.8) / r_, 1.6)
    count = heading("0 done", 30, accent(0)).move_to([stage.center[0], stage.y1 - 0.2, 0])
    scene.play(FadeIn(bar), FadeIn(count), run_time=0.4)
    for k in range(times):
        quick = 1.0 if k < 2 else 0.5
        if k == 0:
            scene.caption(f"Read the top line: fewer than {times} so far, so go in.")
        elif k == 1:
            scene.caption("Jump back up and check the count again.")
        elif k == 2:
            scene.caption("Same lines, again and again.")
        scene.play(bar.animate.move_to([code_box.center[0], rows[0].get_center()[1], 0]), run_time=0.45 * quick)
        if k < 2:
            _hold(scene, 1.1)
        scene.play(bar.animate.move_to([code_box.center[0], rows[1].get_center()[1], 0]), run_time=0.35 * quick)
        art = prop(item, cell * 0.8, width=cell * 0.85)
        art.move_to([stage.center[0] + (k % cols - (min(cols, times) - 1) / 2) * cell, stage.y1 - 0.75 - cell * (k // cols + 0.5), 0])
        new = heading(f"{k + 1} done", 30, accent(0)).move_to(count)
        scene.play(FadeIn(art, scale=0.4), FadeOut(count), FadeIn(new), run_time=0.45 * quick)
        count = new
    scene.play(bar.animate.move_to([code_box.center[0], rows[0].get_center()[1], 0]), run_time=0.35)
    scene.caption(f"{times} done: the loop is finished, so carry on below it.")
    scene.play(bar.animate.set_fill(accent(3), 0.45).move_to([code_box.center[0], rows[2].get_center()[1], 0]), run_time=0.6)
    _hold(scene, 1.4)
    _say(scene, "Want a hundred? Change one number, not a hundred lines.")
    return times


# ---------------------------------------------------------------------------
# Physics
# ---------------------------------------------------------------------------

class _Route:
    """A path sampled once, so many charges can move along it cheaply."""

    def __init__(self, points):
        self.p = np.array(points, dtype=float)
        seg = np.linalg.norm(np.diff(self.p, axis=0), axis=1)
        self.s = np.concatenate([[0], np.cumsum(seg)])
        self.length = float(self.s[-1])

    def at(self, s):
        s = s % self.length
        i = min(int(np.searchsorted(self.s, s, side="right")) - 1, len(self.p) - 2)
        f = (s - self.s[i]) / max(self.s[i + 1] - self.s[i], 1e-9)
        return self.p[i] + (self.p[i + 1] - self.p[i]) * f


def circuit(scene, bulbs: int = 2, layout: str = "both", intro: str = ""):
    """Bulbs in one loop, or each on its own loop. Brightness is worked out; then one bulb breaks."""
    room = _room()
    kinds = ["series", "parallel"] if layout == "both" else [layout]
    if len(kinds) == 2:
        spots = [Box(room.x0, room.y0, room.center[0] - 0.35, room.y1), Box(room.center[0] + 0.35, room.y0, room.x1, room.y1)] if room.w > room.h * 1.1 \
            else [Box(room.x0, room.center[1] + 0.2, room.x1, room.y1), Box(room.x0, room.y0, room.x1, room.center[1] - 0.2)]
    else:
        spots = [Box(room.center[0] - min(room.w / 2, 4.2), room.y0, room.center[0] + min(room.w / 2, 4.2), room.y1)]
    clock = ValueTracker(0.0)
    made = []
    for kind, box in zip(kinds, spots):
        name = heading({"series": "Series: one loop", "parallel": "Parallel: a loop each"}[kind], 28, accent(1) if kind == "series" else accent(3))
        _within(name, box.w).move_to([box.center[0], box.y1 - 0.15, 0])
        x0, x1, y0, y1 = box.x0 + 0.5, box.x1 - 0.5, box.y0 + 0.45, box.y1 - 1.35
        wire = _mix(THEME.background, THEME.ink, 0.5)
        lines, routes, seats = VGroup(), [], []
        if kind == "series":
            lines.add(Polygon([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], stroke_width=6, color=wire))
            routes.append(_Route([[(x0 + x1) / 2, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [x0, y0, 0], [(x0 + x1) / 2, y0, 0]]))
            seats = [np.array([x0 + (x1 - x0) * (i + 1) / (bulbs + 1), y1, 0]) for i in range(bulbs)]
        else:
            ys = [y1 - (y1 - y0 - 0.95) * i / max(bulbs - 1, 1) for i in range(bulbs)]
            lines.add(Polygon([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], stroke_width=6, color=wire))
            for yy in ys[1:]:
                lines.add(Line([x0, yy, 0], [x1, yy, 0], stroke_width=6, color=wire))
            for yy in ys:
                routes.append(_Route([[(x0 + x1) / 2, y0, 0], [x1, y0, 0], [x1, yy, 0], [x0, yy, 0], [x0, y0, 0], [(x0 + x1) / 2, y0, 0]]))
                seats.append(np.array([(x0 + x1) / 2, yy, 0]))
        cell = prop("battery", 0.8, width=1.0).move_to([(x0 + x1) / 2, y0, 0])
        patch = Rectangle(width=cell.width + 0.1, height=0.3, stroke_width=0).set_fill(THEME.background, 1).move_to(cell)
        # Equal bulbs: in series each gets 1/N of the voltage, so 1/N² of the power; in parallel, all of it.
        power = 1.0 / bulbs ** 2 if kind == "series" else 1.0
        lamps = []
        for s in seats:
            glow = VGroup(*[Circle(radius=r, stroke_width=0).set_fill("#FFCB1F", 0).move_to(s) for r in (0.78, 0.56)])
            glass = Circle(radius=0.34, stroke_width=5, color=THEME.ink).set_fill(_mix(THEME.background, THEME.ink, 0.15), 1).move_to(s)
            coil = VMobject(stroke_width=4, color=THEME.ink).set_points_as_corners(
                [s + np.array([dx, dy, 0]) for dx, dy in ((-0.34, 0), (-0.15, 0), (-0.08, 0.14), (0, -0.12), (0.08, 0.14), (0.15, 0), (0.34, 0))])
            lamps.append((glow, glass, coil))
        live_ = [True] * len(routes)
        dots = VGroup()
        n_dots = 14 if kind == "series" else 9
        for ri, route in enumerate(routes):
            for k in range(n_dots):
                d = Dot(radius=0.07, color="#FFCB1F").set_z_index(3)
                speed = 1.5 if kind == "parallel" else 1.5 / bulbs
                d.add_updater(lambda m, r=route, k=k, v=speed, n=n_dots: m.move_to(r.at(clock.get_value() * v + r.length * k / n)))
                dots.add(d)
        made.append(dict(kind=kind, lamps=lamps, power=power, dots=dots, per=n_dots, seats=seats, live=live_))
        scene.play(FadeIn(name), Create(lines), FadeIn(patch), FadeIn(cell), *[FadeIn(VGroup(g, c, k)) for g, c, k in lamps], run_time=0.9)

    def lit(p):
        return 0.14 + 0.36 * p, _mix(_mix(THEME.background, THEME.ink, 0.15), "#FFCB1F", 0.25 + 0.75 * p)

    _say(scene, intro or f"The same battery and the same {bulbs} bulbs, wired in two ways." if len(kinds) == 2 else intro or "Follow the current round the circuit.")
    on = []
    for m in made:
        o, tone = lit(m["power"])
        for glow, glass, _ in m["lamps"]:
            on += [glow.animate.set_fill("#FFCB1F", o), glass.animate.set_fill(tone, 1)]
        scene.add(m["dots"])
    scene.play(*on, clock.animate(rate_func=linear).set_value(0.7), run_time=0.7)
    if len(kinds) == 2 or kinds[0] == "series":
        _talk(scene, "In series the current has one path, and the bulbs share the battery's push, so they are dim.", clock)
    if len(kinds) == 2 or kinds[0] == "parallel":
        _talk(scene, "In parallel every bulb gets the battery's full push, so they are all bright.", clock)
    scene.caption("Now break one bulb.")
    anims = []
    for m in made:
        glow, glass, coil = m["lamps"][0]
        c = m["seats"][0]
        cross = VGroup(Line(c + np.array([-0.3, -0.3, 0]), c + np.array([0.3, 0.3, 0]), stroke_width=9, color="#D44A32"),
                       Line(c + np.array([-0.3, 0.3, 0]), c + np.array([0.3, -0.3, 0]), stroke_width=9, color="#D44A32")).set_z_index(6)
        anims.append(Create(cross))
        dead = range(len(m["lamps"])) if m["kind"] == "series" else [0]
        for i in dead:
            anims += [m["lamps"][i][0].animate.set_fill("#FFCB1F", 0), m["lamps"][i][1].animate.set_fill(_mix(THEME.background, THEME.ink, 0.15), 1)]
        stopped = m["dots"] if m["kind"] == "series" else m["dots"][:m["per"]]
        for d in stopped:
            d.clear_updaters()
            anims.append(d.animate.set_opacity(0.0 if m["kind"] == "parallel" else 0.35))
    scene.play(*anims, clock.animate(rate_func=linear).set_value(clock.get_value() + 0.7), run_time=0.7)
    if len(kinds) == 2 or kinds[0] == "series":
        _talk(scene, "In series the loop is cut, so every bulb goes out.", clock)
    if len(kinds) == 2 or kinds[0] == "parallel":
        _talk(scene, "In parallel the other loops still work. That is how your house is wired.", clock)
    for m in made:
        for d in m["dots"]:
            d.clear_updaters()
    return [m["power"] for m in made]


WAYS = {"up": UP, "down": DOWN, "left": LEFT, "right": RIGHT}


def forces(scene, items, item: str = "box", unit: str = "N", intro: str = ""):
    """Pushes and pulls as arrows to scale. Added up, they say whether it speeds up."""
    room = _room()
    net = sum((WAYS[f["text"]] * f["value"] for f in items), np.zeros(3))
    c = room.center + (DOWN * 0.1)
    size = 1.3
    ground = any(f["text"] == "up" for f in items) and any(f["text"] == "down" for f in items)
    thing = prop(item, size, width=1.9).move_to(c)
    top = Rectangle(width=min(room.w, 6.5), height=0.16, stroke_width=0).set_fill("#A9683C", 1).move_to([c[0], thing.get_bottom()[1] - 0.08, 0])
    scene.play(*([FadeIn(top)] if ground else []), FadeIn(thing, shift=DOWN * 0.2), run_time=0.6)
    if intro:
        _say(scene, intro)
    most = max(f["value"] for f in items)
    room_v = min(room.y1 - thing.get_top()[1], thing.get_bottom()[1] - room.y0) - 0.35
    room_h = room.w / 2 - thing.width / 2 - 1.2
    vert, side = [f["value"] for f in items if f["text"] in ("up", "down")], [f["value"] for f in items if f["text"] in ("left", "right")]
    per = min(room_v / max(vert) if vert else 1e9, room_h / max(side) if side else 1e9, 2.4 / most)
    arrows, seen = [], {}
    for i, f in enumerate(items):
        way = WAYS[f["text"]]
        k = seen.get(f["text"], 0)
        seen[f["text"]] = k + 1
        shift = rotate_vector(way, PI / 2) * 0.45 * k
        edge = thing.get_critical_point(way) + shift
        tone = [accent(2), accent(3), accent(1), accent(0)][i % 4]
        arrow = Arrow(edge, edge + way * f["value"] * per, buff=0, stroke_width=11, color=tone, max_tip_length_to_length_ratio=0.3, tip_length=0.3).set_z_index(4)
        words = VGroup(heading(f["label"], 27, tone), _words(f"{_num(f['value'])} {unit}", 24)).arrange(DOWN, buff=0.12)
        if f["text"] in ("up", "down"):
            words.next_to(arrow, RIGHT, buff=0.2)
        else:
            # Beside the thing, never over it.
            _within(words, room.w / 2 - thing.width / 2 - 0.1).next_to(arrow, UP, buff=0.12)
            if way[0] > 0:
                words.shift(RIGHT * max(0, edge[0] + 0.1 - words.get_left()[0])).shift(LEFT * max(0, words.get_right()[0] - room.x1))
            else:
                words.shift(LEFT * max(0, words.get_right()[0] - edge[0] + 0.1)).shift(RIGHT * max(0, room.x0 - words.get_left()[0]))
        arrows.append((arrow, words, way * f["value"] * per, tone))
        scene.play(GrowArrow(arrow), FadeIn(words), run_time=0.7)
        if f.get("caption"):
            _say(scene, f["caption"])
        else:
            _hold(scene, 0.6)
    # Head to tail: the gap between start and finish is the force that is left.
    scene.caption("Lay the arrows head to tail to add them up.")
    x = room.x0 + 0.9 if not any(abs(a[2][0]) > 1e-6 for a in arrows) else room.x0 + 1.2
    at = np.array([x, room.center[1], 0]) if side and not vert else np.array([x, room.center[1] - per * most / 2 * (1 if items[0]["text"] == "up" else -1), 0])
    if side and not vert:
        at = np.array([room.center[0], room.y0 + 0.5, 0])
        if not _wide():
            ends = np.cumsum([0.0] + [float(a[2][0]) for a in arrows])
            at[0] -= (ends.max() + ends.min()) / 2
    laid = VGroup()
    for i, (arrow, _, v, tone) in enumerate(arrows):
        off = np.array([0.22 * i, 0, 0]) if vert and not side else np.array([0, 0.2 * i, 0]) if side and not vert else np.zeros(3)
        ghost = Arrow(at + off, at + off + v, buff=0, stroke_width=9, color=tone, max_tip_length_to_length_ratio=0.3, tip_length=0.26)
        laid.add(ghost)
        scene.play(FadeIn(ghost, target_position=arrow.get_center()), run_time=0.7)
        at = at + v
    size_ = float(np.linalg.norm(net))
    if size_ < 1e-9:
        zero = heading(f"0 {unit}", 40, accent(0)).next_to(laid, RIGHT if vert else UP, buff=0.35)
        scene.play(FadeIn(zero, scale=0.7), run_time=0.4)
        _say(scene, "They cancel exactly, so nothing is left over: the forces are balanced.")
        _say(scene, "Balanced forces never change how something moves. Still things stay still.")
    else:
        way = net / size_
        named = [k for k, v in WAYS.items() if np.allclose(v, way)]
        where = f" {named[0]}" if named else ""
        big = heading(f"{_num(round(size_, 1))} {unit}{where}", 38, accent(0))
        big.next_to(laid, (RIGHT if side else UP) if _wide() else (UP if side else RIGHT), buff=0.4)
        big.shift(LEFT * max(0, big.get_right()[0] - room.x1))
        scene.play(FadeIn(big, scale=0.7), run_time=0.4)
        scene.caption(f"{_num(round(size_, 1))} {unit}{where} is left over, so that is the way it accelerates.")
        moving = VGroup(thing, *[a for a, *_ in arrows], *[w for _, w, *_ in arrows])
        room_to = min(1.6, room.x1 - moving.get_right()[0], moving.get_left()[0] - room.x0) if abs(way[0]) > 0.5 else 0.45
        scene.play(moving.animate.shift(way * max(room_to, 0.3)), run_time=1.6, rate_func=rate_functions.ease_in_quad)
        _hold(scene, 1.4)
    return [float(net[0]), float(net[1])]


def wave(scene, a1: float, f1: float, a2: float, f2: float, intro: str = ""):
    """One wave whose height and speed of wobble can be turned up, one at a time."""
    room = _room()
    top = max(a1, a2)
    crest = room.y1 - (0.45 if _wide() else 1.0)       # the two readings sit above this
    y0 = (crest + room.y0 + 0.5) / 2
    x0, x1 = room.x0 + 0.2, room.x1 - 1.4
    unit = min((crest - y0) / top, 1.3)
    A, F, clock = ValueTracker(a1), ValueTracker(f1), ValueTracker(0.0)
    xs = np.linspace(0, 1, 181)

    def curve():
        ys = A.get_value() * np.sin(2 * PI * (F.get_value() * xs - 0.35 * clock.get_value()))
        pts = np.stack([x0 + (x1 - x0) * xs, y0 + unit * ys, 0 * xs], axis=1)
        line = VMobject(stroke_width=8, color=accent(1)).set_points_as_corners(pts)
        return VGroup(line, Dot(pts[-1], radius=0.15, color=accent(0)))

    middle = DashedLine([x0, y0, 0], [x1 + 0.4, y0, 0], stroke_width=2, color=THEME.muted)
    foot = VGroup(Line([x0, room.y0 + 0.2, 0], [x1, room.y0 + 0.2, 0], stroke_width=3, color=THEME.muted),
                  *[Line([x, room.y0 + 0.1, 0], [x, room.y0 + 0.3, 0], stroke_width=3, color=THEME.muted) for x in (x0, x1)])
    sec = _words("1 second", 22, THEME.muted).next_to(foot, DOWN, buff=0.02).shift(UP * 0.02)
    w_ = live(curve)
    scene.play(Create(middle), FadeIn(foot), FadeIn(sec), FadeIn(w_), run_time=0.7)
    _talk(scene, intro or "A wave. Two numbers describe it.", clock)

    def ruler():
        a = A.get_value() * unit
        x = x1 + 0.55
        return VGroup(Line([x, y0, 0], [x, y0 + a, 0], stroke_width=6, color=accent(2)),
                      Line([x - 0.12, y0 + a, 0], [x + 0.12, y0 + a, 0], stroke_width=6, color=accent(2)),
                      Line([x - 0.12, y0, 0], [x + 0.12, y0, 0], stroke_width=6, color=accent(2)))

    r = live(ruler)
    amp = heading("Amplitude", 30, accent(2)).move_to([x0 + 1.1, room.y1 - 0.1, 0])
    scene.play(FadeIn(r), FadeIn(amp), run_time=0.4)
    _talk(scene, "Amplitude is how far it gets from the middle line.", clock)
    scene.caption(f"{'Turn it up' if a2 > a1 else 'Turn it down'}: {'taller' if a2 > a1 else 'shorter'} waves, but just as many of them.")
    scene.play(A.animate.set_value(a2), clock.animate(rate_func=linear).set_value(clock.get_value() + 2.6), run_time=2.6)

    def hertz():
        return Digits.line(f"{F.get_value():.0f} waves in 1 second = {F.get_value():.0f} Hz", 30, accent(0)).move_to([x1 - 2.2 if _wide() else room.center[0], room.y1 - (0.1 if _wide() else 0.6), 0])

    h = live(hertz)
    scene.play(FadeIn(h), run_time=0.4)
    _talk(scene, "Frequency is how many whole waves fit into one second.", clock)
    scene.caption(f"{'Raise' if f2 > f1 else 'Lower'} the frequency: {'more' if f2 > f1 else 'fewer'} waves, but the same height.")
    scene.play(F.animate.set_value(f2), clock.animate(rate_func=linear).set_value(clock.get_value() + 2.8), run_time=2.8)
    _talk(scene, "For sound, bigger is louder and more frequent is higher pitched.", clock)
    for m in (w_, r, h):
        m.clear_updaters()
    return [a2, f2]


def daynight(scene, intro: str = ""):
    """Looking down on the North Pole: the Sun stays put, the Earth turns, and one person's sky changes with it."""
    room = _room()
    wide = _wide()
    pic, view = room.cut_right(0.36) if wide else room.cut_bottom(0.34)
    R = min(pic.h * 0.4, pic.w * 0.24)
    c = np.array([pic.x1 - R - 0.5, pic.center[1], 0])
    sun = Circle(radius=R * 0.62, stroke_width=0).set_fill("#FFCB1F", 1).move_to([pic.x0 + R * 0.6, pic.center[1], 0])
    rays = VGroup(*[Arrow([sun.get_right()[0] + 0.2, c[1] + k * R * 0.55, 0], [c[0] - R - 0.12, c[1] + k * R * 0.55, 0], buff=0, stroke_width=5,
                          color="#FFCB1F", tip_length=0.18, max_tip_length_to_length_ratio=0.3) for k in (-1, 0, 1)])
    turn = ValueTracker(PI)          # the person starts facing the Sun: noon
    lands = [(0.3, 0.55, 0.30), (1.7, 0.6, 0.24), (2.6, 0.35, 0.2), (3.9, 0.62, 0.28), (5.2, 0.5, 0.25)]

    def earth():
        g = VGroup(Circle(radius=R, stroke_width=0).set_fill("#2F86B5", 1).move_to(c))
        t = turn.get_value()
        for a, d, s in lands:
            g.add(Circle(radius=R * s, stroke_width=0).set_fill("#4FC68D", 1).move_to(c + R * d * np.array([math.cos(a + t), math.sin(a + t), 0])))
        g.add(Circle(radius=R * 0.1, stroke_width=0).set_fill("#F4F7F5", 1).move_to(c))
        g.add(Sector(radius=R, start_angle=-PI / 2, angle=PI, stroke_width=0).set_fill("#0A1517", 0.72).shift(c))
        return g

    def pin():
        a = turn.get_value()
        d = np.array([math.cos(a), math.sin(a), 0])
        return VGroup(Line(c + d * R, c + d * (R + 0.34), stroke_width=7, color=accent(2)), Dot(c + d * (R + 0.42), radius=0.13, color=accent(2)))

    def height():
        """How high the Sun is for that person: 1 at noon, -1 at midnight."""
        return -math.cos(turn.get_value())

    side = min(view.w, view.h - 0.9 if wide else view.w * 0.9)
    pane = Box(view.center[0] - min(view.w, 4.2) / 2, view.center[1] - min(view.h - 0.7, 2.7) / 2 - 0.15, view.center[0] + min(view.w, 4.2) / 2, view.center[1] + min(view.h - 0.7, 2.7) / 2 - 0.15)

    def sky():
        h = height()
        f = min(1.0, max(0.0, (h + 0.18) / 0.45))
        tone = _mix("#0A1517", "#7CCBEA", f)
        if abs(h) < 0.3:
            tone = _mix(tone, "#F0845F", 0.92 * (1 - abs(h) / 0.3))
        g = VGroup(Rectangle(width=pane.w, height=pane.h, stroke_width=0).set_fill(tone, 1).move_to(pane.center))
        if h < -0.12:
            for i, (sx, sy) in enumerate([(0.12, 0.8), (0.3, 0.6), (0.52, 0.85), (0.7, 0.65), (0.88, 0.82), (0.42, 0.42)]):
                g.add(Dot([pane.x0 + pane.w * sx, pane.y0 + pane.h * sy, 0], radius=0.035, color="#F4F7F5").set_opacity(1 - f))
        a = turn.get_value() - PI                          # hours since noon, as an angle
        if h > -0.12:
            sx = pane.center[0] + pane.w * 0.42 * math.sin(a)
            sy = pane.y0 + 0.45 + (pane.h - 1.0) * h
            g.add(Circle(radius=0.26, stroke_width=0).set_fill("#FFCB1F", 1).move_to([sx, max(sy, pane.y0 + 0.3), 0]))
        g.add(Rectangle(width=pane.w, height=0.42, stroke_width=0).set_fill(_mix("#143A2C", "#4FC68D", 0.25 + 0.75 * f), 1).move_to([pane.center[0], pane.y0 + 0.21, 0]))
        return g

    def hour():
        t = (12 + (turn.get_value() - PI) / (2 * PI) * 24) % 24
        return Digits.line(f"{int(t):02d}:00", 34, accent(0)).move_to([view.center[0], pane.y1 + 0.32, 0])

    globe, who, look, clock = live(earth), live(pin), live(sky), live(hour)
    scene.play(FadeIn(sun, scale=0.7), FadeIn(globe), run_time=0.7)
    scene.play(LaggedStart(*[GrowArrow(r) for r in rays], lag_ratio=0.1), run_time=0.6)
    _say(scene, intro or "The Sun lights only the half of the Earth that faces it.")
    scene.play(FadeIn(who), FadeIn(look), FadeIn(clock), run_time=0.6)
    _say(scene, "Here is one person, looking down from above the North Pole. This is their sky at noon.")
    scene.caption("The Earth turns. The Sun does not move round us.")
    scene.play(turn.animate.set_value(PI * 1.5), run_time=2.6, rate_func=SINE)
    _say(scene, "They are carried to the edge of the light: sunset.")
    scene.play(turn.animate.set_value(PI * 2), run_time=2.2, rate_func=SINE)
    _say(scene, "Now they face away from the Sun: midnight.")
    scene.play(turn.animate.set_value(PI * 2.5), run_time=2.2, rate_func=SINE)
    _say(scene, "And back round to the light: sunrise.")
    scene.caption("One full turn takes 24 hours: one day and one night.")
    scene.play(turn.animate.set_value(PI * 5), run_time=5.0, rate_func=linear)
    for m in (globe, who, look, clock):
        m.clear_updaters()
    _hold(scene, 0.6)
    return 24


def particles(scene, item: str = "", intro: str = ""):
    """The same particles as a solid, a liquid and a gas: only how they move and how close they are changes."""
    room = _room()
    wide = _wide()
    names = [("Solid", accent(1), "Solid: packed in rows. They shake, but they stay in place."),
             ("Liquid", accent(3), "Liquid: still touching, but they slide past each other, so it takes the shape of its container."),
             ("Gas", accent(2), "Gas: far apart and fast. They fill all the space there is.")]
    clock = ValueTracker(0.0)
    n = 21
    all_dots = []
    boxes = []
    for i, (name, tone, _) in enumerate(names):
        if wide:
            w = room.w / 3
            b = Box(room.x0 + w * i + 0.15, room.y0 + 0.1, room.x0 + w * (i + 1) - 0.15, room.y1 - 0.65)
        else:
            h = room.h / 3
            b = Box(room.x0 + 0.6, room.y1 - h * (i + 1) + 0.15, room.x1 - 0.6, room.y1 - h * i - 0.6)
        boxes.append(b)
        jar = VMobject(stroke_width=6, color=THEME.muted).set_points_as_corners([[b.x0, b.y1, 0], [b.x0, b.y0, 0], [b.x1, b.y0, 0], [b.x1, b.y1, 0]] + ([[b.x0, b.y1, 0]] if name == "Gas" else []))
        title = heading(name, 30, tone).move_to([b.center[0], b.y1 + 0.32, 0])
        r = min(b.w / 13, b.h / 9, 0.2)
        dots = VGroup()
        rng = np.random.default_rng(7 + i)
        for k in range(n):
            d = Dot(radius=r, color=tone)
            row, col = divmod(k, 7)
            ph = rng.uniform(0, 2 * PI, 4)
            if name == "Solid":
                home = np.array([b.center[0] + (col - 3) * r * 2.08, b.y0 + r * 1.15 + row * r * 2.08, 0])
                d.add_updater(lambda m, h=home, p=ph, r=r: m.move_to(h + 0.16 * r * np.array([math.sin(19 * clock.get_value() + p[0]), math.sin(23 * clock.get_value() + p[1]), 0])))
            elif name == "Liquid":
                per = 7
                rr, cc = divmod(k, per)
                # Full rows sliding to and fro over one another: always touching, never in place.
                slack = max(b.w - 2.3 * r - (per - 1) * 2.08 * r, 0) / 2
                d.add_updater(lambda m, rr=rr, cc=cc, sl=slack, b=b, r=r, p=ph, per=per: m.move_to(
                    [b.center[0] + (cc - (per - 1) / 2) * 2.08 * r + sl * math.sin((0.9 + 0.35 * rr) * clock.get_value() + 2.1 * rr),
                     b.y0 + r * 1.2 + rr * r * 2.1 + 0.18 * r * math.sin(5 * clock.get_value() + p[2]), 0]))
            else:
                v = rng.uniform(1.5, 2.8, 2)
                start = rng.uniform(0, 2, 2)

                def fold(u):
                    u = u % 2
                    return u if u <= 1 else 2 - u
                d.add_updater(lambda m, v=v, s=start, b=b, r=r: m.move_to(
                    [b.x0 + 1.25 * r + (b.w - 2.5 * r) * fold(s[0] + v[0] * clock.get_value() / b.w),
                     b.y0 + 1.25 * r + (b.h - 2.5 * r) * fold(s[1] + v[1] * clock.get_value() / b.h), 0]))
            dots.add(d)
        all_dots.append(dots)
        scene.play(FadeIn(jar), FadeIn(title), FadeIn(dots), run_time=0.5)
    _talk(scene, intro or "The same particles in three containers.", clock)
    for i, (_, tone, line) in enumerate(names):
        frame = Rectangle(width=boxes[i].w + 0.16, height=boxes[i].h + 0.16, stroke_width=5, color=tone).move_to(boxes[i].center)
        scene.play(Create(frame), run_time=0.3)
        _talk(scene, line, clock)
        scene.play(FadeOut(frame), run_time=0.2)
    _talk(scene, "Heat it and the particles move faster: a solid melts, then a liquid boils.", clock)
    for g in all_dots:
        for d in g:
            d.clear_updaters()
    return 3


# ---------------------------------------------------------------------------

def facts(kind: str, **p):
    """The values a picture works out, without drawing it (compared with lib/pictures.ts in tests)."""
    if kind == "numberline":
        return [p["start"] + sum(p["moves"])]
    if kind == "mean":
        return [sum(p["values"]) / len(p["values"])]
    if kind == "triangle":
        return [180 - p["a"] - p["b"]]
    if kind == "bits":
        return [int(c) for c in format(p["value"], "b")]
    if kind == "percent":
        return [p["amount"] * p["part"] / 100]
    if kind == "place":
        return [int(c) * 10 ** (len(str(p["value"])) - 1 - i) for i, c in enumerate(str(p["value"]))]
    if kind == "search":
        lo, hi, looks = 0, p["count"] - 1, 0
        while True:
            mid = (lo + hi) // 2
            looks += 1
            if mid == p["place"] - 1:
                return [p["place"], looks]
            lo, hi = (mid + 1, hi) if mid < p["place"] - 1 else (lo, mid - 1)
    if kind == "forces":
        net = sum((WAYS[f["text"]] * f["value"] for f in p["items"]), np.zeros(3))
        return [float(net[0]), float(net[1])]
    if kind == "cipher":
        return [(ord(c) - 65 + p["shift"]) % 26 for c in p["message"]]
    return []
