"""motionkit — the house style for generated Manim scenes.

Shipped next to every generated script so `from motionkit import *` works in the
sandbox. Free coder models are good at *calling* APIs and bad at inventing
polish, so every effect that makes a video feel produced (painted backdrop,
title cards that become headers, captions, glow, energy sweeps, a dot riding a
graph, camera focus, a clean outro) lives here, pre-tested, behind one call.

Only manim / numpy / math are imported, and `__all__` pins what a star import
exposes, so the sandbox's guarantees are unchanged.
"""

from __future__ import annotations

import math

import numpy as np
from manim import (
    BOLD, DOWN, LEFT, ORIGIN, RIGHT, UL, UP,
    Arrow, Circle, Create, DashedLine, DecimalNumber, Dot, FadeIn, FadeOut,
    GrowArrow, GrowFromCenter, Integer, LaggedStart, Line, ManimColor, MarkupText, MathTex, Mobject,
    MovingCameraScene, NumberLine, Polygon, Rectangle, ReplacementTransform, Restore,
    RoundedRectangle, ShowPassingFlash, Square, SurroundingRectangle, Tex, Text,
    ThreeDScene, TransformMatchingShapes, TransformMatchingTex, ValueTracker, VGroup,
    VMobject, always_redraw, config, interpolate_color, rate_functions,
)

__all__ = [
    "THEME", "set_theme", "accent",
    "StudioScene", "Studio3DScene",
    "tex", "glow", "GlowDot", "pill", "tag",
    "pop_in", "rise_in", "live_number",
]


# ---------------------------------------------------------------------------
# Theme
# ---------------------------------------------------------------------------

class _Theme:
    background = "#0b1020"
    palette = ["#22d3ee", "#a78bfa", "#f472b6", "#fbbf24"]
    ink = "#eceef6"
    muted = "#8a90a6"
    light = False


THEME = _Theme()


def _luma(hex_color: str) -> float:
    r, g, b = ManimColor(hex_color).to_rgb()
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def set_theme(background: str | None = None, palette: list[str] | None = None,
              ink: str | None = None) -> None:
    """Call once at module level, before any scene class."""
    if background:
        THEME.background = background
    if palette:
        THEME.palette = list(palette)
    THEME.light = _luma(THEME.background) > 0.55
    THEME.ink = ink or ("#16161d" if THEME.light else "#eceef6")
    THEME.muted = interpolate_color(
        ManimColor(THEME.ink), ManimColor(THEME.background), 0.45
    ).to_hex()
    if THEME.light:
        # Manim defaults most mobjects to white, which vanishes on a paper background.
        for cls in (Text, MarkupText, MathTex, Tex, DecimalNumber, Integer, Line,
                    Arrow, Dot, Circle, Square, Rectangle, Polygon, NumberLine):
            cls.set_default(color=THEME.ink)


# ---------------------------------------------------------------------------
# Compatibility: Manim calls that crash on valid-looking input
# ---------------------------------------------------------------------------

_grow_arrow_start = GrowArrow.create_starting_mobject


def _grow_any_arrow(self):
    # GrowArrow passes scale_tips=, which only 2D arrows accept; Arrow3D and
    # plain lines raised TypeError and took the whole scene down with them.
    try:
        return _grow_arrow_start(self)
    except TypeError:
        start = self.mobject.copy()
        start.scale(0, about_point=self.point)
        if self.point_color:
            start.set_color(self.point_color)
        return start


GrowArrow.create_starting_mobject = _grow_any_arrow


def accent(i: int = 0) -> str:
    """Palette colour i, cycling. Use it to colour-code one idea consistently."""
    return THEME.palette[i % len(THEME.palette)]


# ---------------------------------------------------------------------------
# Backdrop: a soft radial light + vignette painted straight into the camera's
# background buffer. Zero per-frame cost, immune to FadeOut/clear, and it
# repaints itself if the script sets camera.background_color.
# ---------------------------------------------------------------------------

def _paint(camera) -> np.ndarray:
    h, w = camera.pixel_height, camera.pixel_width
    bg = np.array(ManimColor(camera.background_color).to_rgb())
    tint = np.array(ManimColor(accent(0)).to_rgb())
    lift = np.ones(3) if not THEME.light else np.array([1.0, 0.99, 0.96])

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx - w * 0.5) / (max(w, h) * 0.5)
    ny = (yy - h * 0.42) / (max(w, h) * 0.5)
    r = np.sqrt(nx * nx + ny * ny)

    glow = np.clip(1.0 - r / 0.95, 0.0, 1.0) ** 2          # centre light
    edge = np.clip((r - 0.55) / 0.75, 0.0, 1.0) ** 1.6      # vignette

    if THEME.light:   # paper: lift toward white; a colour tint reads as a grey smudge
        centre = bg + (lift - bg) * 0.35
    else:
        centre = bg + (lift - bg) * 0.035 + (tint - bg) * 0.05
    rgb = bg[None, None, :] + (centre - bg)[None, None, :] * glow[..., None]
    rgb = rgb * (1.0 - (0.42 if not THEME.light else 0.10) * edge[..., None])

    # A little dither stops 8-bit banding in the gradient after h264.
    noise = np.random.default_rng(7).uniform(-0.5, 0.5, (h, w, 1)) / 255.0
    rgb = np.clip(rgb + noise, 0.0, 1.0)

    out = np.empty((h, w, camera.n_channels), dtype=camera.pixel_array_dtype)
    out[..., :3] = (rgb * 255).astype(camera.pixel_array_dtype)
    if camera.n_channels == 4:
        out[..., 3] = 255
    return out


def _install_backdrop(scene) -> None:
    cam = scene.camera

    def init_background(cam=cam):
        cam.background = _paint(cam)

    cam.init_background = init_background
    cam.background_color = THEME.background   # triggers the paint
    cam.reset()


def _frame_w() -> float:
    return config.frame_width


def _frame_h() -> float:
    return config.frame_height


# ---------------------------------------------------------------------------
# Standalone mobjects and animations
# ---------------------------------------------------------------------------

def tex(expr: str, colors: dict | None = None, **kwargs) -> MathTex:
    r"""MathTex with colour-coded symbols that never crashes the render.

    `colors` maps a standalone symbol to a colour, e.g. {"x": accent(0)}.
    Manim's tex_to_color_map splits the formula at every match, and fragments
    such as a bare `^` or half of `\frac` fail to compile; when that happens we
    fall back to the uncoloured formula rather than losing the whole scene.
    """
    if colors:
        try:
            return MathTex(expr, tex_to_color_map=colors, **kwargs)
        except Exception:
            pass
    return MathTex(expr, **kwargs)


def glow(mob: VMobject, color=None, strength: float = 1.0, layers: int = 9) -> VGroup:
    """Returns VGroup(halo, mob). Animate/position the returned group."""
    color = color or mob.get_color()
    base = max(mob.get_stroke_width(), 2.0)
    halo = VGroup()
    for i in range(layers):
        k = (i + 1) / layers
        halo.add(
            mob.copy()
            .clear_updaters()   # a copy of an always_redraw would snap back every frame
            .set_fill(opacity=0)
            .set_stroke(color, width=base + 34 * k * strength,
                        opacity=0.10 * (1 - k) ** 1.5 * min(1.5, strength))
        )
    return VGroup(halo, mob)


class GlowDot(VGroup):
    """A dot with a soft halo — the thing that rides a curve or marks a point."""

    def __init__(self, point=ORIGIN, color=None, radius: float = 0.08, **kwargs):
        super().__init__(**kwargs)
        color = color or accent(0)
        for i, s in enumerate(np.linspace(4.5, 1.6, 7)):
            self.add(Circle(radius=radius * s, stroke_width=0)
                     .set_fill(color, opacity=0.05 + 0.03 * i))
        self.add(Dot(radius=radius, color=color))
        self.add(Dot(radius=radius * 0.45, color="#ffffff").set_opacity(0.85))
        self.move_to(point)


def _as_text(value) -> str:
    """Models pass Text(...) or MathTex(...) where a string is expected; take
    the words out instead of crashing deep inside a helper."""
    if isinstance(value, str):
        return value
    for attr in ("text", "tex_string", "original_text"):
        got = getattr(value, attr, None)
        if isinstance(got, str) and got:
            return got
    return str(value)


def pill(text: str, color=None, font_size: int = 24) -> VGroup:
    """A rounded tag: coloured outline, tinted fill, text inside."""
    color = color or accent(0)
    label = Text(_as_text(text), font_size=font_size, color=color, weight=BOLD)
    box = RoundedRectangle(
        width=label.width + 0.45, height=label.height + 0.28, corner_radius=0.16,
        stroke_color=color, stroke_width=2,
    ).set_fill(color, opacity=0.14)
    return VGroup(box, label.move_to(box))


def tag(mob, text: str, direction=UP, color=None, font_size: int = 24) -> VGroup:
    """A small label with a leader line pointing at `mob`."""
    color = color or accent(1)
    label = text if isinstance(text, Mobject) else Text(_as_text(text), font_size=font_size, color=color)
    label.next_to(mob, direction, buff=0.55)
    leader = Line(label.get_edge_center(-direction), mob.get_edge_center(direction),
                  buff=0.08, stroke_width=2, color=color).set_opacity(0.8)
    return VGroup(leader, label)


def pop_in(mob, run_time: float = 0.8):
    """Grow from the centre with a springy overshoot."""
    return GrowFromCenter(mob, rate_func=rate_functions.ease_out_back, run_time=run_time)


def rise_in(mob, run_time: float = 0.8):
    """Fade in while drifting up into place."""
    return FadeIn(mob, shift=UP * 0.3, rate_func=rate_functions.ease_out_cubic,
                  run_time=run_time)


def live_number(tracker: ValueTracker, decimals: int = 2, color=None,
                font_size: int = 40) -> DecimalNumber:
    """A number that always shows tracker's value. Animate the tracker."""
    num = DecimalNumber(tracker.get_value(), num_decimal_places=decimals,
                        font_size=font_size, color=color or THEME.ink)
    num.add_updater(lambda m: m.set_value(tracker.get_value()))
    return num


def _wrap(text: str, max_chars: int) -> str:
    lines, cur = [], ""
    for word in text.split():
        if cur and len(cur) + 1 + len(word) > max_chars:
            lines.append(cur)
            cur = word
        else:
            cur = (cur + " " + word).strip()
    if cur:
        lines.append(cur)
    return "\n".join(lines[:3])


# ---------------------------------------------------------------------------
# Scene behaviour shared by the 2D and 3D bases
# ---------------------------------------------------------------------------

class _StudioMixin:
    """Methods that need `self` (they play animations or track screen chrome)."""

    _header = None
    _caption = None
    _fixed = False   # 3D scenes pin chrome to the screen

    # ---- plumbing -------------------------------------------------------
    def play(self, *animations, **kwargs):
        # A bare mobject in self.play(...) is a classic slip that crashes the
        # whole scene; showing it with a fade is almost always what was meant.
        animations = tuple(FadeIn(a) if isinstance(a, Mobject) else a for a in animations)
        return super().play(*animations, **kwargs)

    def _pin(self, *mobs):
        # add_fixed_in_frame_mobjects also adds them to the scene; take them back
        # off so they appear through their entrance animation, not instantly.
        if self._fixed:
            self.add_fixed_in_frame_mobjects(*mobs)
            self.remove(*mobs)

    def _pin_like(self, new, ref):
        # In 3D, chrome drawn around a screen-pinned mobject must be pinned too,
        # or it is projected into the scene and flies off at an angle.
        if self._fixed and ref in self.renderer.camera.fixed_in_frame_mobjects:
            self._pin(new)

    def _stage(self):
        # The moving camera's frame joins self.mobjects once it is animated;
        # fading or shifting it would move the camera, so never treat it as content.
        frame = getattr(self.camera, "frame", None)
        return [m for m in self.mobjects if m is not frame]

    def _chrome(self):
        return [m for m in (self._header, self._caption) if m is not None]

    def fit(self, mob, margin: float = 0.6):
        """Scale `mob` down (never up) so it sits inside the frame."""
        max_w, max_h = _frame_w() - 2 * margin, _frame_h() - 2 * margin
        s = min(1.0, max_w / max(mob.width, 1e-6), max_h / max(mob.height, 1e-6))
        if s < 1.0:
            mob.scale(s)
        return mob

    # ---- screen chrome -------------------------------------------------
    def title_card(self, title: str, subtitle: str | None = None, hold: float = 1.2,
                   to_header: bool = True):
        """Cinematic opener. With to_header=True the title then glides up and
        becomes the persistent section header, so the scene flows on without a cut."""
        title = _as_text(title)
        subtitle = _as_text(subtitle) if subtitle is not None else None
        big = Text(title, font_size=64 if _frame_w() > 9 else 46, weight=BOLD,
                   color=THEME.ink)
        self.fit(big, margin=0.9)
        rule = Line(LEFT, RIGHT, stroke_width=5).set_width(min(big.width * 0.8, _frame_w() * 0.6))
        rule.set_color([accent(0), accent(1)])
        rule.next_to(big, DOWN, buff=0.32)
        group = VGroup(big, rule)
        sub = None
        if subtitle:
            sub = Text(subtitle, font_size=30 if _frame_w() > 9 else 24, color=THEME.muted)
            self.fit(sub, margin=0.9)
            sub.next_to(rule, DOWN, buff=0.32)
            group.add(sub)
        group.move_to(ORIGIN)
        self._pin(group)

        self.play(
            LaggedStart(*[FadeIn(ch, shift=UP * 0.35) for ch in big], lag_ratio=0.04),
            run_time=1.3, rate_func=rate_functions.ease_out_cubic,
        )
        # The letters were added one by one; regroup them so `big` moves as a unit.
        self.remove(*big.submobjects)
        self.add(big)
        self.play(GrowFromCenter(rule), *([rise_in(sub)] if sub else []), run_time=0.8)
        self.wait(hold)

        if to_header:
            self.play(FadeOut(rule), *([FadeOut(sub)] if sub else []), run_time=0.4)
            self.header(title, source=big)
        else:
            self.play(FadeOut(group, shift=UP * 0.3), run_time=0.6)

    def header(self, text: str, color=None, source=None):
        """Small persistent section title top-left with an accent bar. Calling it
        again morphs the old header into the new one."""
        color = color or accent(0)
        label = Text(_as_text(text), font_size=30 if _frame_w() > 9 else 24, weight=BOLD, color=THEME.ink)
        if label.width > _frame_w() * 0.7:
            label.scale_to_fit_width(_frame_w() * 0.7)
        bar = RoundedRectangle(width=0.09, height=label.height * 1.35, corner_radius=0.04,
                               stroke_width=0).set_fill(color, 1)
        new = VGroup(bar, label).arrange(RIGHT, buff=0.2)
        new.to_corner(UL, buff=0.45)
        self._pin(new)

        if source is not None:
            self.play(ReplacementTransform(source, label), FadeIn(bar, shift=RIGHT * 0.2),
                      run_time=1.0, rate_func=rate_functions.ease_in_out_cubic)
            self.remove(label, bar)
            self.add(new)
        elif self._header is not None:
            self.play(ReplacementTransform(self._header, new), run_time=0.8)
        else:
            self.play(FadeIn(bar, shift=DOWN * 0.2), rise_in(label), run_time=0.7)
            self.remove(bar, label)
            self.add(new)
        self._header = new
        return new

    def caption(self, text: str, hold: float | None = None):
        """Lower-third subtitle. A new caption cross-fades over the old one.
        Keep main content above y = -2.6 so captions never overlap it."""
        wide = _frame_w() > 9
        body = Text(_wrap(_as_text(text), 58 if wide else 30), font_size=26 if wide else 22,
                    color=THEME.ink, line_spacing=0.9)
        if body.width > _frame_w() * 0.86:
            body.scale_to_fit_width(_frame_w() * 0.86)
        plate = RoundedRectangle(width=body.width + 0.6, height=body.height + 0.34,
                                 corner_radius=0.14, stroke_width=0)
        plate.set_fill(THEME.background, opacity=0.72)
        new = VGroup(plate, body.move_to(plate)).to_edge(DOWN, buff=0.3)
        self._pin(new)

        anims = [FadeIn(new, shift=UP * 0.15)]
        if self._caption is not None:
            anims.append(FadeOut(self._caption, shift=DOWN * 0.15))
        self.play(*anims, run_time=0.6)
        self._caption = new
        if hold:
            self.wait(hold)
        return new

    def clear_caption(self):
        if self._caption is not None:
            self.play(FadeOut(self._caption, shift=DOWN * 0.15), run_time=0.4)
            self._caption = None

    # ---- emphasis ------------------------------------------------------
    def highlight(self, mob, color=None, label: str | None = None, direction=DOWN):
        """Draw a rounded box around `mob` (plus an optional pill label).
        Returns the VGroup so you can FadeOut it later."""
        color = color or accent(3)
        box = SurroundingRectangle(mob, color=color, buff=0.16, corner_radius=0.12,
                                   stroke_width=3)
        group = VGroup(box)
        anims = [Create(box)]
        if label is not None and label != "":
            p = label if isinstance(label, Mobject) else pill(label, color=color, font_size=22)
            p.next_to(box, direction, buff=0.18)
            group.add(p)
            anims.append(rise_in(p, run_time=0.6))
        self._pin_like(group, mob)
        self.play(*anims, run_time=0.8)
        return group

    def sweep(self, mob, color=None, run_time: float = 1.2):
        """A bright pulse of light races along mob's outline."""
        color = color or accent(0)
        trail = mob.copy().clear_updaters().set_fill(opacity=0).set_stroke(color, width=6, opacity=1)
        self._pin_like(trail, mob)
        self.play(ShowPassingFlash(trail, time_width=0.35), run_time=run_time)
        self.remove(trail)

    def reveal(self, *mobs, lag: float = 0.15, run_time: float | None = None):
        """Staggered entrance: each mobject drifts up into place, one after another."""
        self.play(
            LaggedStart(*[FadeIn(m, shift=UP * 0.25) for m in mobs], lag_ratio=lag),
            run_time=run_time or min(0.7 + 0.25 * len(mobs), 2.4),
            rate_func=rate_functions.ease_out_cubic,
        )

    def morph(self, source, target, run_time: float = 1.4):
        """Best transform for the pair: matching-TeX for equations, matching
        shapes for text, a plain replacement otherwise. Use `target` afterwards."""
        tex = (MathTex, Tex)
        if isinstance(source, tex) and isinstance(target, tex):
            anim = TransformMatchingTex(source, target, path_arc=0.35)
        elif isinstance(source, Text) and isinstance(target, Text):
            anim = TransformMatchingShapes(source, target, path_arc=0.35)
        else:
            anim = ReplacementTransform(source, target)
        self.play(anim, run_time=run_time, rate_func=rate_functions.ease_in_out_cubic)
        return target

    # ---- graphs --------------------------------------------------------
    def trace(self, axes, func, x_range=None, color=None, run_time: float = 3.0,
              drop_line: bool = True, readout: bool = False):
        """Draw a graph while a glowing dot rides its tip. Returns the finished
        graph (the dot is removed). `readout=True` shows f(x) next to the dot."""
        color = color or accent(0)
        x0, x1 = (x_range or axes.x_range[:2])[:2]
        t = ValueTracker(x0 + 1e-3)

        def tip():
            x = t.get_value()
            return axes.c2p(x, func(x))

        live = always_redraw(lambda: axes.plot(
            func, x_range=[x0, max(x0 + 1e-3, t.get_value())], color=color, stroke_width=4))
        dot = GlowDot(tip(), color=color)
        dot.add_updater(lambda d: d.move_to(tip()))
        extras = [live, dot]
        if drop_line:
            drop = always_redraw(lambda: DashedLine(
                axes.c2p(t.get_value(), 0), tip(), stroke_width=2, color=color,
                dash_length=0.08).set_opacity(0.55))
            extras.insert(0, drop)
        if readout:
            num = DecimalNumber(func(x0), num_decimal_places=2, font_size=26, color=color)
            num.add_updater(lambda m: m.set_value(func(t.get_value())).next_to(dot, UP + RIGHT, buff=0.05))
            extras.append(num)

        self.add(*extras)
        self.play(t.animate.set_value(x1), run_time=run_time, rate_func=rate_functions.ease_in_out_sine)
        graph = axes.plot(func, x_range=[x0, x1], color=color, stroke_width=4)
        self.add(graph)
        self.play(*[FadeOut(m) for m in extras if m is not live], run_time=0.4)
        self.remove(live)
        return graph

    # ---- stage ---------------------------------------------------------
    def clear_stage(self, keep=(), run_time: float = 0.7, keep_header: bool = True):
        """Fade out everything (except `keep` and, by default, the header)."""
        keep = set(keep)
        if keep_header and self._header is not None:
            keep.add(self._header)
        out = [m for m in self._stage() if m not in keep]
        if self._caption in out:
            self._caption = None
        if not keep_header:
            self._header = None
        if out:
            self.play(*[FadeOut(m, shift=DOWN * 0.1) for m in out], run_time=run_time)

    def outro(self, takeaway: str, subtitle: str | None = None, hold: float = 2.0):
        """End card: clears the stage and lands the one line the viewer should keep."""
        self.clear_stage(keep_header=False)
        takeaway = _as_text(takeaway)
        subtitle = _as_text(subtitle) if subtitle is not None else None
        line = Text(takeaway, font_size=48 if _frame_w() > 9 else 34, weight=BOLD, color=THEME.ink)
        self.fit(line, margin=1.1)
        box = SurroundingRectangle(line, buff=0.4, corner_radius=0.2, stroke_width=3)
        box.set_stroke([accent(0), accent(1)])
        card = VGroup(glow(box, color=accent(0), strength=0.7), line)
        if subtitle:
            sub = Text(subtitle, font_size=26, color=THEME.muted).next_to(box, DOWN, buff=0.35)
            card.add(sub)
        card.move_to(ORIGIN)
        self._pin(card)
        self.play(pop_in(line), Create(box), run_time=1.0)
        self.play(FadeIn(card[0][0]), *([rise_in(card[2])] if subtitle else []), run_time=0.6)
        self.sweep(box, color=accent(1))
        self.wait(hold)


class _CameraMixin:
    """Camera moves and the automatic outro, shared by the 2D and 3D bases.
    Both expose `self.camera.frame`: a real MovingCamera frame in 2D, and in 3D a
    stand-in rectangle whose size and position drive the 3D camera's zoom and pan."""

    def focus(self, mob, zoom: float = 2.0, run_time: float = 1.4):
        """Push the camera in on `mob` (at most `zoom`x). Header and caption step
        aside meanwhile. Pair every focus() with an unfocus()."""
        if not isinstance(mob, Mobject):   # a point such as axes.c2p(...)
            p = np.array(mob, dtype=float).ravel()
            mob = Dot(np.array([p[0], p[1], p[2] if p.size > 2 else 0.0]), radius=0.05)
        frame = self.camera.frame
        chrome = self._chrome()
        frame.save_state()
        target_w = max(mob.width, mob.height * _frame_w() / _frame_h()) * 1.6
        target_w = min(_frame_w(), max(target_w, _frame_w() / zoom))
        self.play(frame.animate.move_to(mob).set(width=target_w),
                  *[FadeOut(c) for c in chrome],
                  run_time=run_time, rate_func=rate_functions.ease_in_out_cubic)
        self._hidden_chrome = chrome

    def unfocus(self, run_time: float = 1.2):
        """Return the camera to the full frame and bring the chrome back."""
        chrome = getattr(self, "_hidden_chrome", [])
        frame = self.camera.frame
        if getattr(frame, "saved_state", None) is not None:
            anim = Restore(frame)
        else:
            anim = frame.animate.move_to(ORIGIN).set(width=_frame_w())
        self.play(anim, *[FadeIn(c) for c in chrome],
                  run_time=run_time, rate_func=rate_functions.ease_in_out_cubic)
        self._hidden_chrome = []

    def tear_down(self):
        frame = self.camera.frame
        if abs(frame.width - _frame_w()) > 1e-3 or np.linalg.norm(frame.get_center()) > 1e-3:
            self.play(frame.animate.move_to(ORIGIN).set(width=_frame_w()), run_time=0.8)
        visible = self._stage()
        if visible:
            self.play(*[FadeOut(m) for m in visible], run_time=0.6)
        super().tear_down()


class StudioScene(_CameraMixin, _StudioMixin, MovingCameraScene):
    """Default base for 2D scenes: painted backdrop, theme-aware defaults,
    camera moves, and an automatic fade-out so scenes cut together cleanly."""

    def setup(self):
        super().setup()
        _install_backdrop(self)


class Studio3DScene(_CameraMixin, _StudioMixin, ThreeDScene):
    """3D variant. Header, caption, title cards and outro stay pinned to the screen.
    `self.camera.frame` works as in 2D (scale/move it to zoom/pan), so code written
    for MovingCameraScene does not crash here."""

    _fixed = True

    def setup(self):
        super().setup()
        _install_backdrop(self)
        cam = self.camera
        frame = Rectangle(width=_frame_w(), height=_frame_h(), stroke_opacity=0, fill_opacity=0)
        cam.frame = frame
        last = {"w": frame.width, "c": frame.get_center().copy()}

        def sync(dt):
            # Only push changes, so move_camera()/set_camera_orientation(zoom=...)
            # called directly still work when the frame is left alone.
            w, c = frame.width, frame.get_center()
            if abs(w - last["w"]) > 1e-6 or np.linalg.norm(c - last["c"]) > 1e-6:
                cam.zoom_tracker.set_value(_frame_w() / max(w, 1e-3))
                cam._frame_center.move_to(c)
                last["w"], last["c"] = w, c.copy()

        self.add_updater(sync)
