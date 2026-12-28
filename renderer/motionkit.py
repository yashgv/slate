"""motionkit — Slate's house style and maths toolkit for generated Manim scenes.

Shipped next to every generated script so `from motionkit import *` works in the
sandbox. Coder models are good at *calling* APIs and bad at inventing polish or
getting geometry exactly right, so both live here, pre-tested, behind one call:
the look (painted backdrop, title cards that become headers, captions, glow,
sweeps, camera focus, a clean outro) and the maths (styled axes, tangents and
secants that follow a tracker, Riemann sums, areas, vectors and matrices acting
on a grid, complex maps, the unit circle, surfaces and solids in 3D, step-by-step
derivations). Every helper computes from the actual function, so a drawing can
never disagree with its formula.

Only manim (with manimpango and svgelements, which it brings), numpy and math are
imported, plus re, and json / os / sys / tempfile / ElementTree used solely to load
the bundled art and fonts and to write the layout audit report, and `__all__` pins what a star import
exposes, so the sandbox's guarantees for the generated script are unchanged.
"""

from __future__ import annotations

import functools
import hashlib
import inspect
import json
import math
import os
import re
import sys
import tempfile
import time
from pathlib import Path
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape as xml_escape

import manimpango
import numpy as np
import svgelements as se
from manim import (
    BOLD, DEGREES, DOWN, LEFT, ORIGIN, PI, RIGHT, UL, UP, UR,
    Angle, AnnularSector, ApplyComplexFunction, ApplyMatrix, Arc, Arrow, Arrow3D, Axes, Brace, Circle, ComplexPlane,
    Create, DashedLine, DashedVMobject, DecimalNumber, Dot, Dot3D, FadeIn, FadeOut, GrowArrow,
    GrowFromCenter, GrowFromEdge, Integer, LaggedStart,
    Line, ManimColor, MarkupText, MathTex, Mobject, MovingCameraScene, NumberLine, NumberPlane,
    Paragraph, ParametricFunction, Polygon, Polyhedron, Rectangle, ReplacementTransform, Restore,
    RightAngle, RoundedRectangle, ShowPassingFlash, Sphere, Square, Surface, SurroundingRectangle, SVGMobject,
    Tex, Text, ThreeDAxes, ThreeDScene, Transform, TransformMatchingShapes, TransformMatchingTex,
    ValueTracker, VGroup, VMobject, Write, always_redraw, config, interpolate_color, rate_functions,
)
from manim.animation.animation import prepare_animation

__all__ = [
    "THEME", "set_theme", "accent",
    "StudioScene", "Studio3DScene",
    "tex", "glow", "GlowDot", "pill", "tag",
    "pop_in", "rise_in", "live_number", "live_value", "prop", "PROPS", "heading", "centre_lines",
    # maths, 2D
    "slope", "plane_axes", "plot_in", "tangent_line", "live_tangent", "secant_line", "riemann",
    "area_under", "live_plot", "label_at", "brace_label", "angle_mark", "right_angle",
    "vector", "grid_plane", "basis_vectors", "complex_plane", "trig_circle",
    # maths, 3D
    "axes3d", "surface_plot", "revolve", "curve3d", "vector3d", "point3d",
    "Polyhedron", "Sphere", "Surface", "Dot3D",
    "ShowCreation", "TextMobject", "TexMobject", "DashedRectangle",
    # algorithms
    "bar_row", "graph_view",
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
    flat = False   # Slate's own look: one flat colour, no centre light, no vignette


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
    THEME.flat = THEME.background.lower() == "#152c2e"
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
# Bundled art and type
# ---------------------------------------------------------------------------
# The renderer runs scripts next to a copy of this file and points SLATE_KIT_DIR
# at the originals; anywhere else the art and fonts sit beside this file.

_KIT = Path(os.environ.get("SLATE_KIT_DIR") or Path(__file__).resolve().parent)



def _windows_fontconfig():
    """On Windows, a font added through the system makes every later label rescan
    all installed fonts (1.7 s each, against 0.1 s). Fontconfig, which Linux uses
    anyway, does not. It has no configuration there, so it gets a small one."""
    home = Path(tempfile.gettempdir()) / "slate-fontconfig"
    home.mkdir(exist_ok=True)
    text = ('<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig>'
            f"<dir>{xml_escape((_KIT / 'fonts').as_posix())}</dir><dir>WINDOWSFONTDIR</dir>"
            f"<cachedir>{xml_escape(home.as_posix())}</cachedir></fontconfig>\n")
    conf = home / f"{hashlib.sha1(text.encode()).hexdigest()[:12]}.conf"
    if not conf.exists():
        part = conf.with_suffix(f".{os.getpid()}")
        part.write_text(text, encoding="utf-8")
        os.replace(part, conf)
    os.environ["FONTCONFIG_FILE"] = str(conf)
    os.environ["PANGOCAIRO_BACKEND"] = "fc"


_register = manimpango.register_font
if sys.platform == "win32" and "PANGOCAIRO_BACKEND" not in os.environ:
    try:
        _windows_fontconfig()
        _register = manimpango.fc_register_font
    except OSError:
        pass   # slower, but the same picture

for _font in sorted((_KIT / "fonts").glob("*.ttf")):
    try:
        _register(str(_font))
    except Exception:  # noqa: BLE001 -- the system font is a fine fallback
        pass
# One family, two weights: Pango picks the nearer of the two files (500 and 800).
_BODY = {"font": "Gabarito"} if any(f.startswith("Gabarito") for f in manimpango.list_fonts()) else {}
_HEAD = {**_BODY, "weight": BOLD}
if _BODY:
    Text.set_default(**_BODY)
    MarkupText.set_default(**_BODY)

# Pango wraps text at the pixel width of the video, so a caption that fits in HD
# broke onto a second line, over the next one, in a preview. Lines are broken by
# _wrap() and nowhere else.
_orig_text2svg = Text._text2svg


def _unwrapped_text2svg(self, *args, **kwargs):
    width = config["pixel_width"]
    config["pixel_width"] = 20_000
    try:
        return _orig_text2svg(self, *args, **kwargs)
    finally:
        config["pixel_width"] = width


Text._text2svg = _unwrapped_text2svg

PROPS = tuple(sorted(f.stem for f in (_KIT / "art").glob("*.svg")))


class _Art(SVGMobject):
    """Manim parses a drawing through a temporary copy written beside it. Two
    scenes rendering at once then delete each other's copy, and a read-only art
    folder fails outright, so the copy goes to a private temporary folder."""

    def generate_mobject(self):
        source = self.get_file_path()
        with tempfile.TemporaryDirectory(prefix="slate-art-") as d:
            copy = Path(d) / source.name
            self.modify_xml_tree(ET.parse(source)).write(copy)
            svg = se.SVG.parse(str(copy))
        mobjects, self.id_to_vgroup_dict = self.get_mobjects_from(svg)
        self.add(*mobjects)
        self.flip(RIGHT)
        return self


def prop(name: str, height: float = 1.0, width: float | None = None) -> SVGMobject:
    """A drawing from Slate's own art (renderer/art), by name: prop("rocket", 1.5).
    Only these files can be loaded, never a path. An unknown name gives the
    question mark, so a wrong guess never costs the scene."""
    key = str(name or "").strip().lower()
    mob = _Art(str(_KIT / "art" / f"{key if key in PROPS else 'question'}.svg"))
    mob.scale_to_fit_height(height)
    if width is not None and mob.width > width:
        mob.scale_to_fit_width(width)
    return mob


def centre_lines(mob: Text) -> Text:
    """Centre each line of a wrapped Text (Manim sets every line flush left)."""
    lines = [len("".join(line.split())) for line in str(mob.original_text).split("\n")]
    if len(lines) > 1 and sum(lines) == len(mob.submobjects):
        middle, k = mob.get_center()[0], 0
        for n in lines:
            line = VGroup(*mob.submobjects[k:k + n])
            line.shift(RIGHT * (middle - line.get_center()[0]))
            k += n
    return mob


def heading(text: str, font_size: int = 40, color=None) -> Text:
    """A line in the heading face."""
    return Text(_as_text(text), font_size=font_size, color=color or THEME.ink, **_HEAD)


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

# Backward compatibility aliases
ShowCreation = Create
TextMobject = Tex
TexMobject = MathTex

# DashedRectangle constructor: handles models generating DashedRectangle
def DashedRectangle(*args, width=2.0, height=1.0, color="#ffffff", stroke_width=4, dash_length=0.2, **kwargs):
    clean = {k: v for k, v in kwargs.items() if k not in ("dash_length", "num_dashes", "dashed_ratio")}
    rect = Rectangle(*args, width=width, height=height, color=color, stroke_width=stroke_width, **clean)
    num_dashes = kwargs.get("num_dashes", max(4, int(2 * (width + height) / max(0.05, dash_length))))
    return DashedVMobject(rect, num_dashes=num_dashes, dashed_ratio=kwargs.get("dashed_ratio", 0.5))

# Safe get_start and get_end on Mobject (prevents: Cannot call Mobject.get_start for a Mobject with no points)
_orig_get_start = Mobject.get_start
_orig_get_end = Mobject.get_end

def _safe_get_start(self):
    try:
        if hasattr(self, "points") and len(self.points) > 0:
            return np.array(self.points[0])
    except Exception:
        pass
    return self.get_center()

def _safe_get_end(self):
    try:
        if hasattr(self, "points") and len(self.points) > 0:
            return np.array(self.points[-1])
    except Exception:
        pass
    return self.get_center()

Mobject.get_start = _safe_get_start
Mobject.get_end = _safe_get_end

# Safe Line kwarg handling (models often pass dash_length to Line instead of DashedLine)
_orig_line_init = Line.__init__
def _safe_line_init(self, *args, **kwargs):
    kwargs.pop("dash_length", None)
    _orig_line_init(self, *args, **kwargs)
Line.__init__ = _safe_line_init

# Axes.get_graph compatibility
if not hasattr(Axes, "get_graph"):
    Axes.get_graph = lambda self, *args, **kwargs: self.plot(*args, **kwargs)

# High-speed lightweight Sphere and Surface (prevents 180s Cairo software 3D timeouts)
_orig_sphere_init = Sphere.__init__


def _fast_sphere_init(self, *args, **kwargs):
    if "resolution" not in kwargs:
        kwargs["resolution"] = (8, 12)  # ~96 polygons instead of 1,152 (12x faster)
    _orig_sphere_init(self, *args, **kwargs)


Sphere.__init__ = _fast_sphere_init

_orig_surface_init = Surface.__init__


def _fast_surface_init(self, *args, **kwargs):
    if "resolution" not in kwargs:
        kwargs["resolution"] = (12, 12)
    else:
        # Cairo draws every face every frame: past ~24x24 a scene takes minutes.
        r = kwargs["resolution"]
        r = (r, r) if isinstance(r, (int, float)) else tuple(r)
        kwargs["resolution"] = (min(int(r[0]), 24), min(int(r[1]), 24))
    _orig_surface_init(self, *args, **kwargs)
    # Manim sets each face's Bezier handles by a finite difference scaled up
    # 100000x, so wherever the function's derivative blows up (sqrt(x) at 0, a
    # cone's tip, a cusp) handles shoot off to infinity and draw spikes across
    # the frame. Straight-edged faces look the same at these resolutions.
    self.make_jagged()


Surface.__init__ = _fast_surface_init

# Robust Polyhedron patch
_orig_polyhedron_init = Polyhedron.__init__


def _safe_polyhedron_init(self, *args, **kwargs):
    if "vertices" in kwargs and "vertex_coords" not in kwargs:
        kwargs["vertex_coords"] = kwargs.pop("vertices")
    elif len(args) > 0 and "vertex_coords" not in kwargs:
        kwargs["vertex_coords"] = args[0]
        args = args[1:]
    elif "vertex_coords" not in kwargs:
        kwargs["vertex_coords"] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]]

    # Ensure all coordinates are strictly 3D points [x, y, z] to prevent (1, 4) broadcast errors
    coords = kwargs.get("vertex_coords", [])
    clean_coords = []
    for pt in coords:
        try:
            p = [float(x) for x in pt]
            if len(p) >= 3:
                clean_coords.append(p[:3])
            elif len(p) == 2:
                clean_coords.append([p[0], p[1], 0.0])
            else:
                clean_coords.append([0.0, 0.0, 0.0])
        except Exception:
            clean_coords.append([0.0, 0.0, 0.0])
    kwargs["vertex_coords"] = clean_coords

    for f_key in ("faces", "face_coords", "face_indices"):
        if f_key in kwargs and "faces_list" not in kwargs:
            kwargs["faces_list"] = kwargs.pop(f_key)
    if len(args) > 0 and "faces_list" not in kwargs:
        kwargs["faces_list"] = args[0]
        args = args[1:]
    elif "faces_list" not in kwargs:
        kwargs["faces_list"] = [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]]

    faces_config = dict(kwargs.get("faces_config") or {})
    for style_key in ("fill_opacity", "color", "fill_color", "stroke_width", "stroke_color"):
        if style_key in kwargs:
            faces_config[style_key] = kwargs.pop(style_key)
    kwargs["faces_config"] = faces_config

    try:
        _orig_polyhedron_init(self, **kwargs)
    except Exception:
        VGroup.__init__(self)
        coords = kwargs.get("vertex_coords", [])
        flist = kwargs.get("faces_list", [])
        for f in flist:
            pts = [coords[idx] for idx in f if idx < len(coords)]
            if len(pts) >= 3:
                self.add(Polygon(*pts, **faces_config))


Polyhedron.__init__ = _safe_polyhedron_init


# A colour the model invented ("#", "#12345", "teal_ish") used to take the
# whole scene down with ValueError("Color # not found"). Fall back to the ink.
_orig_color_init = ManimColor.__init__


def _safe_color_init(self, value, alpha: float = 1.0, *args, **kwargs):
    try:
        _orig_color_init(self, value, alpha, *args, **kwargs)
    except (ValueError, TypeError):
        _orig_color_init(self, THEME.ink, alpha)


ManimColor.__init__ = _safe_color_init


# LaTeX that fails to compile used to kill the scene. Retry softened, then as
# plain text, and remember it: the layout audit reports it so the review pass
# can fix the formula properly while the video still renders.
_TEX_FALLBACKS: list[str] = []

_UNICODE_TEX = {
    "≤": r"\le ", "≥": r"\ge ", "≠": r"\ne ", "≈": r"\approx ", "×": r"\times ", "·": r"\cdot ",
    "÷": r"\div ", "±": r"\pm ", "∞": r"\infty ", "π": r"\pi ", "θ": r"\theta ", "α": r"\alpha ",
    "β": r"\beta ", "λ": r"\lambda ", "μ": r"\mu ", "σ": r"\sigma ", "Δ": r"\Delta ", "∑": r"\sum ",
    "∫": r"\int ", "√": r"\sqrt ", "∂": r"\partial ", "∇": r"\nabla ", "∈": r"\in ", "→": r"\to ",
    "⇒": r"\Rightarrow ", "−": "-", "–": "-", "²": "^2", "³": "^3", "′": "'",
}


def _soften(s: str) -> str:
    """Repair the usual model LaTeX slips: unicode maths, stray specials,
    unbalanced braces, environments MathTex already provides."""
    for k, v in _UNICODE_TEX.items():
        s = s.replace(k, v)
    s = re.sub(r"\\begin\{[a-z*]+\}|\\end\{[a-z*]+\}", "", s)
    s = re.sub(r"(?<!\\)([%#$])", r"\\\1", s)
    s = s.strip().rstrip("\\").strip()
    depth = 0
    out = []
    for ch in s:
        if ch == "{":
            depth += 1
        elif ch == "}":
            if depth == 0:
                continue
            depth -= 1
        out.append(ch)
    return "".join(out) + "}" * depth


def _plain(s: str) -> str:
    """Last resort: the formula's words and numbers as upright text."""
    s = re.sub(r"\\[A-Za-z]+", " ", s)
    s = re.sub(r"[^A-Za-z0-9 .,:;=+\-()<>/']", " ", s)
    s = " ".join(s.split()) or "?"
    return r"\text{" + s[:80] + "}"


_orig_mathtex_init = MathTex.__init__


def _safe_mathtex_init(self, *tex_strings, **kwargs):
    try:
        _orig_mathtex_init(self, *tex_strings, **kwargs)
        return
    except Exception as e:  # noqa: BLE001 -- LaTeX compile error, bad colour-map split
        first = e
    kw = {k: v for k, v in kwargs.items() if k not in ("tex_to_color_map", "substrings_to_isolate")}
    joined = " ".join(_source(s) for s in tex_strings)
    for attempt in (joined, _soften(joined), _plain(joined)):
        try:
            _orig_mathtex_init(self, attempt, **kw)
            if attempt is not joined:
                _TEX_FALLBACKS.append(joined)
            return
        except Exception:  # noqa: BLE001
            continue
    raise first


MathTex.__init__ = _safe_mathtex_init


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
    if THEME.flat:
        out = np.full((h, w, camera.n_channels), 255, dtype=camera.pixel_array_dtype)
        out[..., :3] = np.round(bg * 255).astype(camera.pixel_array_dtype)
        return out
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

def tex(*parts, colors: dict | None = None, **kwargs) -> MathTex:
    r"""MathTex with colour-coded symbols that never crashes the render.

    tex(r"f'(x) = 2x", {"x": accent(0)}). `colors` maps a standalone symbol to
    a colour. Several LaTeX parts (like MathTex accepts) and a list of parts
    work too, and the colour map may be passed in any position.
    Manim's tex_to_color_map splits the formula at every match, and fragments
    such as a bare `^` or half of `\frac` fail to compile; when that happens we
    fall back to the uncoloured formula rather than losing the whole scene.
    """
    strs: list[str] = []
    for p in parts:
        if isinstance(p, dict):
            colors = colors or p
        elif isinstance(p, (list, tuple)):
            strs.extend(str(s) for s in p)
        elif p is not None:
            strs.append(_source(p))
    colors = colors or kwargs.pop("tex_to_color_map", None)
    if not strs:
        strs = [" "]
    if colors:
        try:
            return MathTex(*strs, tex_to_color_map=colors, **kwargs)
        except Exception:  # noqa: BLE001
            pass
    return MathTex(*strs, **kwargs)


def glow(mob: VMobject, color=None, strength: float = 1.0, layers: int = 4) -> VGroup:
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


def _source(value) -> str:
    """Models pass Text(...) or MathTex(...) where a string is expected; take
    the words out instead of crashing deep inside a helper."""
    if isinstance(value, str):
        return value
    for attr in ("text", "tex_string", "original_text"):
        got = getattr(value, attr, None)
        if isinstance(got, str) and got:
            return got
    return str(value)


def _as_text(value) -> str:
    """The same, for words that are not LaTeX: a power written x^2 gets a raised digit."""
    return re.sub(r"\^(?:\{(\d+)\}|(\d+))", lambda m: (m[1] or m[2]).translate(_POWERS), _source(value))


_POWERS = str.maketrans("0123456789", "\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079")


def pill(text: str, color=None, font_size: int = 24) -> VGroup:
    """A rounded tag: coloured outline, tinted fill, text inside."""
    color = color or accent(0)
    label = Text(_as_text(text), font_size=font_size, color=color, **_HEAD)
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


def live_value(fn, decimals: int = 2, color=None, font_size: int = 36) -> DecimalNumber:
    """A number that always shows fn(), e.g. live_value(lambda: slope(f, x.get_value()))."""
    num = DecimalNumber(float(fn()), num_decimal_places=decimals, font_size=font_size,
                        color=color or THEME.ink)
    num.add_updater(lambda m: m.set_value(float(fn())))
    return num


# ---------------------------------------------------------------------------
# Maths toolkit. Everything is computed from the actual functions (points via
# axes.c2p, slopes numerically), so drawings and labels can never disagree.
# ---------------------------------------------------------------------------

_MATHY = re.compile(r"[\\^_=+\-*/<>()|{}]|^[A-Za-z]$|^[A-Za-z]'+$|^\d")


def _label(text, color=None, font_size: int = 34):
    """A label from a string: MathTex for anything mathematical, Text for words."""
    if isinstance(text, Mobject):
        return text
    text = _as_text(text)
    if _MATHY.search(text.strip()):
        return tex(text, font_size=font_size, color=color or THEME.ink)
    return Text(text, font_size=int(font_size * 0.78), color=color or THEME.ink)


def slope(f, x: float, h: float = 1e-4) -> float:
    """Numerical derivative f'(x) (central difference)."""
    return (f(x + h) - f(x - h)) / (2 * h)


def plane_axes(x_range=(-4, 4, 1), y_range=(-3, 3, 1), width: float | None = None,
               height: float | None = None, labels=("x", "y"), numbers: bool = False,
               grid: bool = False) -> Axes:
    """Axes styled for the house look and sized to the safe area (clear of the
    header and the caption). `labels=None` drops the axis labels; numbers=True
    adds tick numbers. Position it afterwards (e.g. .to_edge(LEFT))."""
    fw, fh = _frame_w(), _frame_h()
    height = height or max(2.5, fh - 3.0)
    width = width or min(fw - 1.6, fw * (0.58 if fw > fh else 0.86))
    axis = {"stroke_color": THEME.ink, "stroke_width": 2.2, "stroke_opacity": 0.75,
            "include_tip": True, "tip_width": 0.16, "tip_height": 0.16, "font_size": 24}
    axes = Axes(x_range=list(x_range), y_range=list(y_range), x_length=width, y_length=height,
                axis_config=axis, x_axis_config={"include_numbers": numbers},
                y_axis_config={"include_numbers": numbers})
    if grid:
        lines = VGroup()
        x0, x1, dx = (list(x_range) + [1])[:3]
        y0, y1, dy = (list(y_range) + [1])[:3]
        for x in np.arange(x0, x1 + 1e-9, dx):
            lines.add(Line(axes.c2p(x, y0), axes.c2p(x, y1)))
        for y in np.arange(y0, y1 + 1e-9, dy):
            lines.add(Line(axes.c2p(x0, y), axes.c2p(x1, y)))
        lines.set_stroke(THEME.ink, width=1, opacity=0.08)
        axes.add_to_back(lines)
    if labels:
        xl, yl = labels
        axes.add(axes.get_axis_labels(x_label=_label(xl, THEME.muted, 30),
                                      y_label=_label(yl, THEME.muted, 30)))
    return axes.move_to(DOWN * 0.05)


def _visible_runs(axes, f, x0: float, x1: float, samples: int = 600):
    """The sub-intervals of [x0, x1] where y = f(x) is finite and inside the
    axes' y-range, with their ends found by bisection so curves stop exactly at
    the edge of the plot (and break cleanly at poles such as 1/x)."""
    y0, y1 = axes.y_range[:2]
    pad = 0.01 * (y1 - y0)

    def ok(x):
        try:
            y = float(f(x))
        except Exception:  # noqa: BLE001 -- outside the domain (log of a negative, ...)
            return False
        return math.isfinite(y) and y0 - pad <= y <= y1 + pad

    def edge(inside, outside):
        for _ in range(30):
            mid = (inside + outside) / 2
            inside, outside = (mid, outside) if ok(mid) else (inside, mid)
        return inside

    xs = np.linspace(x0, x1, samples)
    flags = [ok(x) for x in xs]
    runs, start = [], None
    for i, inside in enumerate(flags):
        if inside and start is None:
            start = xs[i] if i == 0 else edge(xs[i], xs[i - 1])
        elif not inside and start is not None:
            runs.append((start, edge(xs[i - 1], xs[i])))
            start = None
    if start is not None:
        runs.append((start, xs[-1]))
    return [(a, b) for a, b in runs if b - a > (x1 - x0) / samples]


def _plot(axes, f, a: float, b: float, **kwargs):
    # A fine, explicit step: Manim's default samples ~10 points per axis tick,
    # which turns sin(10x) into a blob.
    return axes.plot(f, x_range=[a, b, (b - a) / 240], **kwargs)


def plot_in(axes, f, x_range=None, color=None, stroke_width: float = 4) -> VGroup:
    """y = f(x) drawn only where it lies inside the axes (clipped at the plot's
    top and bottom, split at poles). Use this instead of axes.plot."""
    x0, x1 = (x_range or axes.x_range)[:2]
    color = color or accent(0)
    return VGroup(*[_plot(axes, f, a, b, color=color, stroke_width=stroke_width)
                    for a, b in _visible_runs(axes, f, x0, x1)])


def tangent_line(axes, f, x: float, length: float = 3.0, color=None,
                 stroke_width: float = 4) -> Line:
    """The tangent to y=f(x) at x, `length` units long on screen."""
    p = axes.c2p(x, f(x))
    q = axes.c2p(x + 1e-3, f(x) + 1e-3 * slope(f, x))
    d = (q - p) / max(np.linalg.norm(q - p), 1e-9)
    return Line(p - d * length / 2, p + d * length / 2, color=color or accent(2),
                stroke_width=stroke_width)


def live_tangent(axes, f, x: ValueTracker, length: float = 3.0, color=None,
                 dot: bool = True) -> VGroup:
    """A tangent line (and point) that follows the tracker x. Animate x."""
    color = color or accent(2)
    line = always_redraw(lambda: tangent_line(axes, f, x.get_value(), length, color))
    group = VGroup(line)
    if dot:
        d = GlowDot(axes.c2p(x.get_value(), f(x.get_value())), color=color)
        d.add_updater(lambda m: m.move_to(axes.c2p(x.get_value(), f(x.get_value()))))
        group.add(d)
    return group


def secant_line(axes, f, x: float, h: ValueTracker, extend: float = 1.5, color=None) -> VGroup:
    """Secant through (x, f(x)) and (x+h, f(x+h)) plus both points; follows h.
    Animate h toward 0 and it turns into the tangent."""
    color = color or accent(2)

    def build():
        hv = h.get_value() if abs(h.get_value()) > 1e-4 else 1e-4
        a, b = axes.c2p(x, f(x)), axes.c2p(x + hv, f(x + hv))
        d = (b - a) / max(np.linalg.norm(b - a), 1e-9)
        return Line(a - d * extend, b + d * extend, color=color, stroke_width=4)

    p = GlowDot(axes.c2p(x, f(x)), color=accent(0))
    q = GlowDot(axes.c2p(x + h.get_value(), f(x + h.get_value())), color=accent(1))
    q.add_updater(lambda m: m.move_to(axes.c2p(x + h.get_value(), f(x + h.get_value()))))
    return VGroup(always_redraw(build), p, q)


def riemann(axes, f, a: float, b: float, n: int, sample: str = "left",
            opacity: float = 0.6) -> VGroup:
    """n Riemann rectangles for f on [a, b] (sample: left, right or center)."""
    graph = _plot(axes, f, a, b)
    return axes.get_riemann_rectangles(
        graph, x_range=[a, b], dx=(b - a) / n, input_sample_type=sample,
        stroke_width=max(0.4, 1.6 - n / 40), stroke_color=THEME.background,
        fill_opacity=opacity, color=(accent(0), accent(1)),
    )


def area_under(axes, f, a: float, b: float, color=None, opacity: float = 0.4, g=None):
    """Shaded area between y=f(x) and the x-axis (or y=g(x)) on [a, b]."""
    graph = _plot(axes, f, a, b)
    bounded = _plot(axes, g, a, b) if g is not None else None
    return axes.get_area(graph, x_range=[a, b], color=color or accent(0), opacity=opacity,
                         bounded_graph=bounded)


def live_plot(axes, func, x_range=None, color=None, stroke_width: float = 4):
    """A graph redrawn every frame, for functions that read ValueTrackers
    (a parameter sweep, a growing partial sum). Animate the trackers."""
    return always_redraw(lambda: plot_in(axes, func, x_range, color, stroke_width))


def label_at(point, text, direction=UR, color=None, font_size: int = 32):
    """A maths label beside a point (an array such as axes.c2p(1, 2), or a mobject)."""
    lab = _label(text, color, font_size)
    return lab.next_to(point, direction, buff=0.15)


def brace_label(mob, text, direction=DOWN, color=None, font_size: int = 32) -> VGroup:
    """A brace along one side of `mob` with a label: brace_label(seg, "h")."""
    color = color or THEME.muted
    brace = Brace(mob, direction=direction, color=color, buff=0.1)
    lab = _label(text, color if color != THEME.muted else THEME.ink, font_size)
    lab.next_to(brace, direction, buff=0.12)
    return VGroup(brace, lab)


def angle_mark(line1, line2, text=None, radius: float = 0.55, color=None,
               other: bool = False) -> VGroup:
    """Arc marking the angle between two lines that share an endpoint, with an
    optional label such as r"\\theta". other=True marks the reflex side."""
    color = color or accent(3)
    # Angle measures counter-clockwise from line1 to line2; order the lines so
    # the mark lands on the interior angle whichever way they were passed.
    a1, a2 = line1.get_angle(), line2.get_angle()
    if (a2 - a1) % (2 * math.pi) > math.pi:
        line1, line2 = line2, line1
    arc = Angle(line1, line2, radius=radius, other_angle=other, color=color, stroke_width=3)
    group = VGroup(arc)
    if text:
        anchor = Angle(line1, line2, radius=radius + 0.38, other_angle=other).point_from_proportion(0.5)
        group.add(_label(text, color, 30).move_to(anchor))
    return group


def right_angle(line1, line2, size: float = 0.25, color=None) -> RightAngle:
    """The small square marking a right angle between two lines."""
    return RightAngle(line1, line2, length=size, color=color or THEME.muted, stroke_width=2.5)


def _place_vec_label(lab, start, end):
    d = end - start
    n = np.linalg.norm(d)
    d = d / n if n > 1e-9 else RIGHT
    side = np.array([-d[1], d[0], 0.0])
    lab.move_to(end + d * 0.32 + side * 0.22)
    return lab


# ---------------------------------------------------------------------------
# Algorithms: arrays as bars, graphs as nodes and edges. Templates feed them
# frames computed in lib/sim.ts, so the video steps through exactly the trace
# the browser lab shows.
# ---------------------------------------------------------------------------

def bar_row(values, active=(), done=(), width: float | None = None, height: float = 3.4,
            center=ORIGIN, color=None, active_color=None, done_color=None) -> VGroup:
    """One bar per value, labelled, bottoms aligned. Same count every call, so
    Transform(old, bar_row(...)) animates a step without rebuilding the scene."""
    values = [float(v) for v in values]
    n = max(1, len(values))
    width = width or min(_frame_w() * 0.72, 0.9 * n + 0.6)
    slot = width / n
    top = max(max(values, default=1.0), 1e-9)
    color = color or accent(0)
    active_color = active_color or accent(1)
    done_color = done_color or accent(3)
    row = VGroup()
    for i, v in enumerate(values):
        c = active_color if i in active else done_color if i in done else color
        h = max(0.08, height * max(v, 0.0) / top)
        bar = Rectangle(width=slot * 0.78, height=h, stroke_width=0).set_fill(c, opacity=0.9)
        bar.move_to(np.array(center) + np.array([(i - (n - 1) / 2) * slot, -height / 2 + h / 2, 0.0]))
        label = Text(("%g" % v), font_size=22, color=THEME.ink).next_to(bar, DOWN, buff=0.12)
        row.add(VGroup(bar, label))
    return row


def graph_view(positions: dict, edges, scale: float = 2.5, center=ORIGIN, radius: float = 0.3,
               color=None):
    """Nodes (circle + name) at positions in the unit box, scaled, and the edges
    between them. Returns (nodes, lines): dicts keyed by name and by (u, v)."""
    color = color or accent(0)
    at = lambda name: np.array(center) + scale * np.array([positions[name][0], positions[name][1], 0.0])
    lines = {}
    for u, v in edges:
        if u in positions and v in positions:
            lines[(u, v)] = Line(at(u), at(v), buff=radius, stroke_width=3, color=THEME.muted)
    nodes = {}
    for name in positions:
        ring = Circle(radius=radius, stroke_width=3, color=color).set_fill(THEME.background, opacity=1).move_to(at(name))
        nodes[name] = VGroup(ring, Text(str(name), font_size=24, color=THEME.ink).move_to(ring))
    return nodes, lines


def vector(axes, coords, color=None, text=None, origin=(0, 0)) -> VGroup:
    """An arrow from `origin` to `coords` in the axes'/plane's coordinates, with an
    optional label at its tip. Returns VGroup(arrow[, label])."""
    color = color or accent(0)
    start, end = axes.c2p(*origin), axes.c2p(*coords)
    arrow = Arrow(start, end, buff=0, color=color, stroke_width=5,
                  max_tip_length_to_length_ratio=0.18, max_stroke_width_to_length_ratio=8)
    # Remembered so apply_matrix() can move the vector exactly.
    arrow.vec_from = np.array(origin[:2], dtype=float)
    arrow.vec_to = np.array(coords[:2], dtype=float)
    group = VGroup(arrow)
    if text:
        group.add(_place_vec_label(_label(text, color, 32), start, end))
    return group


def grid_plane(x_range=(-8, 8, 1), y_range=(-5, 5, 1), unit: float = 1.0) -> NumberPlane:
    """A coordinate grid for linear-algebra scenes (the thing a matrix moves)."""
    return NumberPlane(
        x_range=list(x_range), y_range=list(y_range),
        x_length=(x_range[1] - x_range[0]) * unit, y_length=(y_range[1] - y_range[0]) * unit,
        background_line_style={"stroke_color": accent(0), "stroke_width": 1.6, "stroke_opacity": 0.55},
        faded_line_ratio=1,
        axis_config={"stroke_color": THEME.ink, "stroke_width": 2.5},
    )


def basis_vectors(plane) -> VGroup:
    """i-hat and j-hat on `plane`, colour-coded and labelled."""
    return VGroup(vector(plane, (1, 0), accent(3), r"\hat{\imath}"),
                  vector(plane, (0, 1), accent(1), r"\hat{\jmath}"))


def complex_plane(x_range=(-4, 4, 1), y_range=(-3, 3, 1)) -> ComplexPlane:
    """The complex plane at unit scale and centred, as apply_complex() expects."""
    return ComplexPlane(
        x_range=list(x_range), y_range=list(y_range),
        background_line_style={"stroke_color": accent(0), "stroke_width": 1.6, "stroke_opacity": 0.55},
        faded_line_ratio=1,
        axis_config={"stroke_color": THEME.ink, "stroke_width": 2.5},
    )


def trig_circle(theta: ValueTracker, radius: float = 2.0, center=ORIGIN,
                show_cos: bool = True, show_sin: bool = True) -> VGroup:
    """Unit circle with a point at angle theta (radians), its radius, the angle
    arc, and the cos / sin projections, all following the tracker."""
    center = np.array(center, dtype=float)
    circle = Circle(radius=radius, color=THEME.muted, stroke_width=2.5).move_to(center)
    axes_lines = VGroup(
        Line(center + LEFT * (radius + 0.4), center + RIGHT * (radius + 0.4)),
        Line(center + DOWN * (radius + 0.4), center + UP * (radius + 0.4)),
    ).set_stroke(THEME.ink, width=1.5, opacity=0.4)

    # Read the centre and radius off the circle every frame, so the group can be
    # moved or scaled after it is built and the live parts follow.
    def tip():
        t = theta.get_value()
        c, r = circle.get_center(), circle.width / 2
        return c + r * np.array([math.cos(t), math.sin(t), 0.0])

    def parts():
        t = theta.get_value()
        c, p = circle.get_center(), tip()
        foot = np.array([p[0], c[1], 0.0])
        g = VGroup(Line(c, p, color=THEME.ink, stroke_width=3))
        if abs(t) > 1e-3:
            g.add(Arc(radius=0.45, start_angle=0, angle=t, arc_center=c,
                      color=accent(3), stroke_width=3))
        if show_cos:
            g.add(Line(c, foot, color=accent(0), stroke_width=6))
        if show_sin:
            g.add(Line(foot, p, color=accent(1), stroke_width=6))
        return g

    dot = GlowDot(tip(), color=accent(2))
    dot.add_updater(lambda m: m.move_to(tip()))
    return VGroup(axes_lines, circle, always_redraw(parts), dot)


# ---- 3D -------------------------------------------------------------------

def axes3d(x_range=(-3, 3, 1), y_range=(-3, 3, 1), z_range=(-2, 2, 1), size: float = 6.0,
           z_size: float | None = None, labels: bool = True) -> ThreeDAxes:
    """3D axes for a Studio3DScene, styled to match the 2D ones."""
    ax = ThreeDAxes(x_range=list(x_range), y_range=list(y_range), z_range=list(z_range),
                    x_length=size, y_length=size, z_length=z_size or size * 0.62,
                    axis_config={"stroke_color": THEME.ink, "stroke_width": 2,
                                 "stroke_opacity": 0.7, "include_tip": False})
    if labels:
        lab = ax.get_axis_labels(
            x_label=MathTex("x", color=THEME.muted, font_size=40),
            y_label=MathTex("y", color=THEME.muted, font_size=40),
            z_label=MathTex("z", color=THEME.muted, font_size=40))
        for m in lab:
            m.face_camera = True   # Studio3DScene keeps these upright, facing the viewer
        ax.add(lab)
    return ax


def _flat(surface, mesh_opacity: float = 0.45):
    # Manim's 3D shading washes faces that point at the light out to white.
    # Flat faces keep the colour scale readable (and render faster); a faint
    # mesh supplies the depth cue the shading used to.
    surface.set_shade_in_3d(False)
    surface.set_stroke(THEME.background, width=0.6, opacity=mesh_opacity)
    return surface


def surface_plot(axes, f, x_range=None, y_range=None, resolution: int = 14,
                 opacity: float = 0.9, colors=None) -> Surface:
    """The surface z = f(x, y) over the axes, coloured by height (low -> high
    runs through `colors`, default pink -> sky -> amber)."""
    xr = list(x_range or axes.x_range[:2])
    yr = list(y_range or axes.y_range[:2])
    res = resolution if isinstance(resolution, (tuple, list)) else (resolution, resolution)
    s = Surface(lambda u, v: axes.c2p(u, v, f(u, v)), u_range=xr[:2], v_range=yr[:2],
                resolution=tuple(int(r) for r in res[:2]), fill_opacity=opacity)
    scale = list(colors) if isinstance(colors, (list, tuple)) else ([colors] if colors else [])
    if len(scale) == 1:
        s.set_fill(scale[0], opacity=opacity)      # one colour: a plain surface
    else:
        s.set_fill_by_value(axes=axes, colorscale=scale or [accent(2), accent(0), accent(1)], axis=2)
    return _flat(s)


def revolve(axes, f, a: float, b: float, color=None, opacity: float = 0.65,
            resolution: int = 14) -> Surface:
    """The solid made by revolving y = f(x), a <= x <= b, about the x-axis."""
    s = Surface(
        lambda u, v: axes.c2p(u, f(u) * math.cos(v), f(u) * math.sin(v)),
        u_range=[a, b], v_range=[0, 2 * math.pi], resolution=(resolution, resolution),
        fill_opacity=opacity, checkerboard_colors=False,
    )
    s.set_fill(color or accent(0), opacity=opacity)
    return _flat(s)


def curve3d(axes, fn, t_range=(0, 2 * math.pi), color=None, stroke_width: float = 5) -> VGroup:
    """A space curve: fn(t) -> (x, y, z) in the axes' coordinates. Drawn over a
    dark casing so it stays readable on top of a surface of any colour."""
    path = lambda t: axes.c2p(*fn(t))
    casing = ParametricFunction(path, t_range=list(t_range), stroke_width=stroke_width + 4,
                                color=THEME.background).set_stroke(opacity=0.85)
    line = ParametricFunction(path, t_range=list(t_range), color=color or accent(0),
                              stroke_width=stroke_width)
    return VGroup(casing, line)


def vector3d(axes, coords, color=None, origin=(0, 0, 0)) -> Arrow3D:
    """An arrow in 3D, in the axes' coordinates."""
    return Arrow3D(start=axes.c2p(*origin), end=axes.c2p(*coords), color=color or accent(0),
                   thickness=0.025, height=0.25, base_radius=0.07)


def point3d(axes, coords, color=None, radius: float = 0.08) -> Dot3D:
    return Dot3D(axes.c2p(*coords), radius=radius, color=color or accent(1))


def _wrap(text: str, max_chars: int, max_lines: int = 3) -> str:
    """Break into as few lines as fit, evened out so no line is left with one word."""
    def broken(limit: int) -> list[str]:
        lines, cur = [], ""
        for word in text.split():
            if cur and len(cur) + 1 + len(word) > limit:
                lines.append(cur)
                cur = word
            else:
                cur = (cur + " " + word).strip()
        return lines + [cur] if cur else lines

    lines = broken(max_chars)
    if 1 < len(lines) <= max_lines:
        limit = max_chars
        while limit > 8 and len(broken(limit - 1)) == len(lines):
            limit -= 1
        lines = broken(limit)
    return "\n".join(lines[:max_lines])


# ---------------------------------------------------------------------------
# Layout audit
# ---------------------------------------------------------------------------
# A scene can render cleanly and still look broken: a label clipped by the
# frame edge, two equations stacked on each other, a diagram sliding under the
# subtitle. After every play() the audit measures what is on screen and notes
# those defects with the script line that produced them. The renderer collects
# the report (SLATE_AUDIT_DIR) and the web app feeds it to a polish pass.

_TEXT_TYPES = (Text, MarkupText, Paragraph, MathTex, Tex, DecimalNumber)
_AUDIT_MAX = 12

# Check mode (the renderer sets SLATE_CHECK=1 for its fast `manim -s` pass):
# animations are skipped, so measure what a real render will cost instead.
# After each play, time one real frame (updaters + drawing) with what is on
# stage; frame cost x animation seconds is the render's work. Sampling stops
# after _COST_SAMPLE_BUDGET seconds and the peak cost stands in for the rest.
_CHECK = os.environ.get("SLATE_CHECK") == "1"
_COST_SAMPLE_BUDGET = 6.0


def _visible(mob) -> bool:
    for m in mob.family_members_with_points():
        if m.get_fill_opacity() > 0.05 or m.get_stroke_opacity() > 0.05:
            return True
    return False


def _box(mob):
    """(x0, y0, x1, y1) of a mobject's bounding box."""
    lo, hi = mob.get_corner(np.array([-1, -1, 0])), mob.get_corner(np.array([1, 1, 0]))
    return lo[0], lo[1], hi[0], hi[1]


def _overlap(a, b) -> float:
    """Intersection area as a fraction of the smaller box."""
    w = min(a[2], b[2]) - max(a[0], b[0])
    h = min(a[3], b[3]) - max(a[1], b[1])
    if w <= 0 or h <= 0:
        return 0.0
    smaller = min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))
    return (w * h) / max(smaller, 1e-6)


def _text_units(mob):
    """The text objects inside `mob`, each treated as one unit (not its glyphs)."""
    if isinstance(mob, _TEXT_TYPES):
        return [mob]
    out = []
    for sub in mob.submobjects:
        out.extend(_text_units(sub))
    return out


def _describe(mob) -> str:
    # Text.text has its spaces stripped; original_text is what the script wrote.
    for attr in ("original_text", "tex_string", "text"):
        value = getattr(mob, attr, None)
        if isinstance(value, str) and value.strip():
            snippet = " ".join(value.split())
            snippet = snippet if len(snippet) <= 40 else snippet[:37] + "..."
            return f'{type(mob).__name__} "{snippet}"'
    if isinstance(mob, DecimalNumber):
        return "a live number"
    texts = _text_units(mob)
    if texts:
        return f"a {type(mob).__name__} containing {_describe(texts[0])}"
    return f"a {type(mob).__name__}"


def _script_line() -> int | None:
    """Line of the generated script (scene.py) that is running right now."""
    f = sys._getframe(1)
    while f is not None:
        if f.f_code.co_filename.endswith("scene.py"):
            return f.f_lineno
        f = f.f_back
    return None


# ---------------------------------------------------------------------------
# Scene behaviour shared by the 2D and 3D bases
# ---------------------------------------------------------------------------

class _StudioMixin:
    """Methods that need `self` (they play animations or track screen chrome)."""

    _header = None
    _caption = None
    _fixed = False   # 3D scenes pin chrome to the screen
    # Every run_time and wait is multiplied by this. The web app sets it on a
    # scene class (`time_scale = 0.6`) to bring a too-heavy scene inside its
    # render budget deterministically, without rewriting the scene.
    time_scale = 1.0

    def _time_scale(self) -> float:
        try:
            s = float(self.time_scale)
        except (TypeError, ValueError):
            return 1.0
        return min(1.0, max(0.25, s)) if math.isfinite(s) else 1.0

    # ---- plumbing -------------------------------------------------------
    def play(self, *animations, **kwargs):
        # A bare mobject in self.play(...) is a classic slip that crashes the
        # whole scene; showing it with a fade is almost always what was meant.
        animations = tuple(FadeIn(a) if isinstance(a, Mobject) else a for a in animations)
        scale = self._time_scale()
        if scale != 1.0:
            animations = tuple(prepare_animation(a) for a in animations)
            if kwargs.get("run_time") is not None:
                kwargs["run_time"] = max(0.05, float(kwargs["run_time"]) * scale)
            else:
                for a in animations:
                    a.run_time = max(0.05, a.run_time * scale)
        result = super().play(*animations, **kwargs)
        if _CHECK:
            try:
                self._measure()
            except Exception:  # noqa: BLE001 -- measuring must never break a check
                pass
        try:
            self._audit()
        except Exception:  # noqa: BLE001 -- the audit must never break a render
            pass
        return result

    # (Scene.wait plays a Wait animation through self.play, so waits scale too.)

    # ---- render cost (check mode) ---------------------------------------
    def _measure(self):
        """A real render draws the static mobjects once per animation into a
        cached background, then per frame only runs the updaters and redraws
        what moves (manim's `moving_mobjects`). Time exactly those two things."""
        d = self.__dict__
        seconds = float(getattr(self, "duration", 0.0) or 0.0)
        moving = [m for m in (getattr(self, "moving_mobjects", None) or []) if m in self.mobjects]
        if d.get("_cost_spent", 0.0) < _COST_SAMPLE_BUDGET:
            fps = float(config.frame_rate or 24)
            t0 = time.perf_counter()
            self.update_mobjects(1.0 / fps)
            if moving:
                self.renderer.update_frame(self, mobjects=moving, ignore_skipping=True)
            per_frame = time.perf_counter() - t0
            self.renderer.update_frame(self, ignore_skipping=True)
            once = time.perf_counter() - t0 - per_frame
            d["_cost_spent"] = d.get("_cost_spent", 0.0) + per_frame + once
            d["_cost_peak"] = max(d.get("_cost_peak", 0.0), per_frame)
            d["_once_peak"] = max(d.get("_once_peak", 0.0), once)
        else:
            per_frame = d.get("_cost_peak", 0.0) if moving else 0.0
            once = d.get("_once_peak", 0.0)
        d["_anim_seconds"] = d.get("_anim_seconds", 0.0) + seconds
        d["_plays"] = d.get("_plays", 0) + 1
        d["_work"] = d.get("_work", 0.0) + seconds * per_frame
        d["_static"] = d.get("_static", 0.0) + once

    # ---- layout audit ---------------------------------------------------
    def _audit(self):
        # 3D projection makes screen boxes meaningless, and while the camera is
        # pushed in, content outside the zoomed frame is the point of the shot.
        if self._fixed or getattr(self, "_tearing_down", False):
            return
        frame = getattr(self.camera, "frame", None)
        fw, fh = (frame.width, frame.height) if frame is not None else (_frame_w(), _frame_h())
        if abs(fw - _frame_w()) > 0.02 * _frame_w():
            return
        cx, cy = (frame.get_center()[:2] if frame is not None else (0.0, 0.0))
        fx0, fy0, fx1, fy1 = cx - fw / 2, cy - fh / 2, cx + fw / 2, cy + fh / 2

        chrome = [c for c in self._chrome() if c in self.mobjects and _visible(c)]
        content = [m for m in self._stage() if m not in chrome and _visible(m)]
        line = _script_line()

        def clipped(b, tol):
            if b[2] < fx0 or b[0] > fx1 or b[3] < fy0 or b[1] > fy1:
                return None   # fully off screen: an exit or an entrance, not a defect
            edges = [("left", fx0 - b[0]), ("right", b[2] - fx1),
                     ("bottom", fy0 - b[1]), ("top", b[3] - fy1)]
            side, by = max(edges, key=lambda e: e[1])
            return (side, by) if by > tol else None

        texts = []
        for mob in content:
            b = _box(mob)
            # Ground planes and backdrops are meant to bleed past the frame.
            backdrop = (b[2] - b[0]) >= 0.85 * fw or (b[3] - b[1]) >= 0.85 * fh
            units = [u for u in _text_units(mob) if _visible(u)]
            texts.extend(units)
            for u in units:
                hit = clipped(_box(u), 0.08)
                if hit:
                    self._note("clipped", u, line,
                               f"{_describe(u)} is cut off by the {hit[0]} edge of the frame "
                               f"(sticks out {hit[1]:.1f} units)")
            if not units and not backdrop:
                hit = clipped(b, 0.35)
                if hit:
                    self._note("clipped", mob, line,
                               f"{_describe(mob)} is partly outside the {hit[0]} edge of the frame "
                               f"({hit[1]:.1f} units)")
            for c in chrome:
                if not backdrop and _overlap(b, _box(c)) > 0.12:
                    which = "caption" if c is self._caption else "header"
                    self._note("chrome", mob, line,
                               f"{_describe(mob)} runs into the {which}; keep content "
                               + ("above y = -2.5" if which == "caption" else "clear of the top-left corner"))
                # One label under the caption is lost even when the group it belongs to is mostly clear.
                for u in units:
                    if u is not mob and _overlap(_box(u), _box(c)) > 0.35:
                        self._note("chrome", u, line,
                                   f"{_describe(u)} is hidden by the {'caption' if c is self._caption else 'header'}; "
                                   "move it clear")

        for i, a in enumerate(texts):
            for b in texts[i + 1:]:
                if a in b.get_family() or b in a.get_family():
                    continue
                if _overlap(_box(a), _box(b)) > 0.2:
                    self._note("overlap", (a, b), line,
                               f"{_describe(a)} overlaps {_describe(b)}; move one of them apart")

    def _note(self, kind, key, line, message):
        issues = self.__dict__.setdefault("_issues", {})
        ident = (kind, id(key) if not isinstance(key, tuple) else tuple(id(k) for k in key))
        if ident in issues or len(issues) >= _AUDIT_MAX:
            return
        issues[ident] = {
            "kind": kind,
            "line": line,
            "t": round(float(getattr(self.renderer, "time", 0.0)), 1),
            "message": message + (f" (at line {line})" if line else ""),
        }

    def _audit_flush(self):
        folder = os.environ.get("SLATE_AUDIT_DIR")
        if not folder:
            return
        try:
            os.makedirs(folder, exist_ok=True)
            issues = list(self.__dict__.get("_issues", {}).values())
            for formula in dict.fromkeys(_TEX_FALLBACKS):   # unique, in order
                issues.append({
                    "kind": "latex", "line": None, "t": 0.0,
                    "message": f"the formula {formula[:60]!r} did not compile and is shown simplified; "
                               "rewrite it as valid amsmath LaTeX",
                })
            with open(os.path.join(folder, type(self).__name__ + ".json"), "w", encoding="utf-8") as fh:
                json.dump(issues, fh)
            if _CHECK:
                d = self.__dict__
                with open(os.path.join(folder, type(self).__name__ + ".cost.json"), "w", encoding="utf-8") as fh:
                    json.dump({
                        "seconds": round(d.get("_anim_seconds", 0.0), 2),
                        "plays": d.get("_plays", 0),
                        # per-frame work: seconds of animation x seconds per frame (check resolution)
                        "work": round(d.get("_work", 0.0), 4),
                        # once per animation: drawing the static background
                        "static": round(d.get("_static", 0.0), 4),
                        "peak_frame": round(d.get("_cost_peak", 0.0), 4),
                        "three_d": bool(self._fixed),
                    }, fh)
        except Exception:  # noqa: BLE001
            pass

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
        wide = _frame_w() > 9
        big = Text(_wrap(title, 24 if wide else 16, 4), line_spacing=0.8, font_size=64 if _frame_w() > 9 else 46, color=THEME.ink, **_HEAD)
        centre_lines(big)
        self.fit(big, margin=0.9)
        rule = Line(LEFT, RIGHT, stroke_width=5).set_width(min(big.width * 0.8, _frame_w() * 0.6))
        rule.set_color(accent(0) if THEME.flat else [accent(0), accent(1)])
        rule.next_to(big, DOWN, buff=0.32)
        group = VGroup(big, rule)
        sub = None
        if subtitle:
            sub = Text(_wrap(subtitle, 52 if wide else 30), line_spacing=0.9, font_size=30 if wide else 24, color=THEME.muted)
            centre_lines(sub)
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
        label = Text(_as_text(text), font_size=30 if _frame_w() > 9 else 24, color=THEME.ink, **_HEAD)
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
        body = Text(_wrap(_as_text(text), 58 if wide else 34), font_size=27,
                    color=THEME.ink, line_spacing=0.9)
        centre_lines(body)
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
        lo, hi = (x_range or axes.x_range[:2])[:2]
        # Only draw where the curve is inside the plot: ride the longest visible
        # stretch, then add any other visible pieces (e.g. both branches of 1/x).
        runs = _visible_runs(axes, func, lo, hi) or [(lo, hi)]
        x0, x1 = max(runs, key=lambda r: r[1] - r[0])
        t = ValueTracker(x0 + 1e-3)

        def tip():
            x = t.get_value()
            return axes.c2p(x, func(x))

        live = always_redraw(lambda: _plot(
            axes, func, x0, max(x0 + 1e-3, t.get_value()), color=color, stroke_width=4))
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
        graph = _plot(axes, func, x0, x1, color=color, stroke_width=4)
        self.add(graph)
        others = VGroup(*[_plot(axes, func, a, b, color=color, stroke_width=4)
                          for a, b in runs if (a, b) != (x0, x1)])
        self.play(*[FadeOut(m) for m in extras if m is not live],
                  *([Create(others)] if len(others) else []), run_time=0.6)
        self.remove(live)
        graph.pieces = others   # the other branches, if any
        return graph

    # ---- maths ---------------------------------------------------------
    def pin(self, *mobs):
        """3D scenes: keep these flat on the screen (equations, labels, readouts)
        instead of floating in 3D space. Call before animating them in. In 2D
        scenes it does nothing, so it is always safe. Returns the first mobject."""
        self._pin(*mobs)
        return mobs[0] if mobs else None

    def derive(self, *steps, colors: dict | None = None, at=None, scale: float = 1.0,
               run_time: float = 1.3, hold: float = 0.7):
        """Write the first LaTeX step, then morph through the rest, matching
        common symbols so only what changes moves. The first step may also be
        an equation already on screen: the derivation then continues from it.
        `at` is a point or mobject to centre on (default: where the first step
        is). Returns the final MathTex (keep using it)."""
        on_screen = isinstance(steps[0], Mobject)
        first = steps[0] if on_screen else tex(steps[0], colors).scale(scale)
        mobs = [first] + [tex(s, colors).scale(scale) for s in steps[1:]]
        widest = max(m.width for m in mobs)
        limit = _frame_w() * (0.42 if _frame_w() > _frame_h() else 0.86)
        if widest > limit:
            for m in mobs[1:] if on_screen else mobs:
                m.scale(limit / widest)
        if at is None and on_screen:
            at = first
        for m in mobs[1:] if on_screen else mobs:
            if at is not None:
                m.move_to(at.get_center() if isinstance(at, Mobject) else np.array(at, dtype=float))
        if not on_screen:
            self._pin(mobs[0])
            self.play(Write(mobs[0]), run_time=run_time)
        current = mobs[0]
        for m in mobs[1:]:
            self.wait(hold)
            self._pin(m)
            self.play(TransformMatchingTex(current, m, path_arc=0.25), run_time=run_time,
                      rate_func=rate_functions.ease_in_out_cubic)
            current = m
        return current

    def derive_steps(self, steps, colors: dict | None = None, at=None, width: float | None = None,
                     run_time: float = 1.3, hold: float = 0.7):
        """A derivation with its reasons: `steps` is [(latex, why), ...]. Each
        step morphs into the next while its reason ("expand the square") shows
        as a pill underneath. All steps share one scale, so the equation never
        jumps in size; `width` caps the widest step (default: the safe width).
        Returns the final MathTex."""
        mobs = [tex(latex, colors) for latex, _ in steps]
        widest = max(m.width for m in mobs)
        limit = width or _frame_w() * (0.42 if _frame_w() > _frame_h() else 0.86)
        if widest > limit:
            for m in mobs:
                m.scale(limit / widest)
        where = (at.get_center() if isinstance(at, Mobject) else np.array(at, dtype=float)) if at is not None else ORIGIN
        for m in mobs:
            m.move_to(where)
        self._pin(mobs[0])
        self.play(Write(mobs[0]), run_time=run_time)
        current, note = mobs[0], None
        for m, (_, why) in zip(mobs[1:], steps[1:]):
            self.wait(hold)
            self._pin(m)
            anims = [TransformMatchingTex(current, m, path_arc=0.25)]
            nxt = None
            if why:
                nxt = pill(why, color=accent(1), font_size=22).next_to(m, DOWN, buff=0.45)
                self._pin(nxt)
                anims.append(FadeIn(nxt, shift=UP * 0.1))
            if note is not None:
                anims.append(FadeOut(note))
            self.play(*anims, run_time=run_time, rate_func=rate_functions.ease_in_out_cubic)
            current, note = m, nxt
        self.wait(hold)
        if note is not None:
            self.play(FadeOut(note), run_time=0.4)
        return current

    def refine(self, axes, f, a: float, b: float, ns=(4, 8, 16, 32), sample: str = "left",
               run_time: float = 1.0, hold: float = 0.4):
        """Riemann rectangles that subdivide in place (n = 4, 8, 16, ...),
        converging on the area. Returns the final rectangles."""
        rects = riemann(axes, f, a, b, ns[0], sample)
        self.play(LaggedStart(*[GrowFromEdge(r, DOWN) for r in rects], lag_ratio=0.08),
                  run_time=run_time)
        for n in ns[1:]:
            self.wait(hold)
            nxt = riemann(axes, f, a, b, n, sample)
            self.play(Transform(rects, nxt), run_time=run_time,
                      rate_func=rate_functions.ease_in_out_cubic)
        return rects

    def apply_matrix(self, matrix, plane, *mobs, run_time: float = 2.5, ghost: bool = True):
        """Apply a 2x2 matrix to `plane` and everything in `mobs`, about the
        plane's origin. Vectors from vector() stay crisp arrows (only their tip
        moves) and keep their labels beside the tip. ghost=True leaves a faint
        copy of the original grid behind for reference."""
        m = np.array(matrix, dtype=float)
        origin = plane.c2p(0, 0)
        if ghost:
            g = plane.copy().clear_updaters().set_stroke(opacity=0.18)
            self.add(g)
            self.bring_to_back(g)

        anims, moved = [], []
        for mob in mobs:
            is_vec = isinstance(mob, VGroup) and len(mob) > 0 and hasattr(mob[0], "vec_to")
            if not is_vec:
                anims.append(ApplyMatrix(m, mob, about_point=origin))
                continue
            # Vectors are rebuilt from their coordinates (read off the plane before
            # it moves) instead of being sheared, which would bend their tips.
            a, b = m @ mob[0].vec_from, m @ mob[0].vec_to
            start, end = plane.c2p(*a), plane.c2p(*b)
            target = mob.copy()
            target[0].put_start_and_end_on(start, end)
            if len(target) > 1:
                _place_vec_label(target[1], start, end)
            anims.append(Transform(mob, target))
            moved.append((mob[0], a, b))
        anims.insert(0, ApplyMatrix(m, plane, about_point=origin))
        self.play(*anims, run_time=run_time, rate_func=rate_functions.ease_in_out_cubic)
        for arrow, a, b in moved:
            arrow.vec_from, arrow.vec_to = a, b

    def apply_complex(self, func, plane, run_time: float = 3.0):
        """Bend the plane through a complex function z -> func(z) (e.g.
        lambda z: z**2 or np.exp). Use complex_plane() so the scene's coordinates
        are the complex numbers themselves."""
        plane.prepare_for_nonlinear_transform()
        self.play(ApplyComplexFunction(func, plane), run_time=run_time,
                  rate_func=rate_functions.ease_in_out_sine)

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
        wide = _frame_w() > 9
        line = Text(_wrap(takeaway, 34 if wide else 20, 7), line_spacing=0.85, font_size=48 if wide else 34,
                    color=THEME.ink, **_HEAD)
        centre_lines(line)
        self.fit(line, margin=1.1)
        if THEME.flat:
            self._heal(line, subtitle, hold)
            return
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


    def _heal(self, line, subtitle, hold):
        """Slate's own end card: the slipped dot of the logo slides back into a
        whole one, and the line to remember lands under it."""
        left = AnnularSector(inner_radius=0, outer_radius=0.5, angle=PI, start_angle=PI / 2)
        right = AnnularSector(inner_radius=0, outer_radius=0.5, angle=PI, start_angle=-PI / 2)
        halves = VGroup(left, right).set_fill(accent(0), 1).set_stroke(width=0)
        dot = halves.copy()
        card = VGroup(dot, line).arrange(DOWN, buff=0.55)
        if subtitle:
            card.add(Text(_wrap(subtitle, 52), font_size=26, color=THEME.muted).next_to(line, DOWN, buff=0.4))
        card.move_to(ORIGIN)
        halves.move_to(dot)
        halves[0].shift(UP * 0.25)
        halves[1].shift(DOWN * 0.25)
        self._pin(halves, line, *card[2:])
        self.play(FadeIn(halves, scale=0.6), run_time=0.5)
        self.play(halves[0].animate.shift(DOWN * 0.25), halves[1].animate.shift(UP * 0.25), run_time=0.6,
                  rate_func=rate_functions.ease_in_out_cubic)
        self.play(rise_in(line), *[rise_in(m) for m in card[2:]], run_time=0.7)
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
        chrome = self._chrome()
        target_w = max(mob.width, mob.height * _frame_w() / _frame_h()) * 1.6
        target_w = min(_frame_w(), max(target_w, _frame_w() / zoom))

        if isinstance(self, ThreeDScene):
            center = mob.get_center() if hasattr(mob, "get_center") else np.array(mob, dtype=float)
            target_zoom = _frame_w() / max(target_w, 1e-3)
            self.move_camera(frame_center=center, zoom=target_zoom, run_time=run_time)
            if chrome:
                self.play(*[FadeOut(c) for c in chrome], run_time=0.4)
        else:
            frame = self.camera.frame
            frame.save_state()
            self.play(frame.animate.move_to(mob).set(width=target_w),
                      *[FadeOut(c) for c in chrome],
                      run_time=run_time, rate_func=rate_functions.ease_in_out_cubic)
        self._hidden_chrome = chrome

    def unfocus(self, run_time: float = 1.2):
        """Return the camera to the full frame and bring the chrome back."""
        chrome = getattr(self, "_hidden_chrome", [])
        if isinstance(self, ThreeDScene):
            self.move_camera(frame_center=ORIGIN, zoom=1.0, run_time=run_time)
            if chrome:
                self.play(*[FadeIn(c) for c in chrome], run_time=0.4)
        else:
            frame = self.camera.frame
            if getattr(frame, "saved_state", None) is not None:
                anim = Restore(frame)
            else:
                anim = frame.animate.move_to(ORIGIN).set(width=_frame_w())
            self.play(anim, *[FadeIn(c) for c in chrome],
                      run_time=run_time, rate_func=rate_functions.ease_in_out_cubic)
        self._hidden_chrome = []

    def tear_down(self):
        self._audit_flush()
        self._tearing_down = True
        frame = getattr(self.camera, "frame", None)
        if frame is not None and (abs(frame.width - _frame_w()) > 1e-3 or np.linalg.norm(frame.get_center()) > 1e-3):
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
    """3D variant. Header, caption, title cards and outro stay pinned to the screen."""

    _fixed = True

    def setup(self):
        super().setup()
        _install_backdrop(self)
        cam = self.camera
        if not hasattr(cam, "frame") or cam.frame is None:
            cam.frame = Rectangle(width=_frame_w(), height=_frame_h(), stroke_opacity=0, fill_opacity=0)
        # Start from a real 3D viewpoint: looking down at ~60 degrees from a corner.
        self.set_camera_orientation(phi=62 * DEGREES, theta=-50 * DEGREES)

    def add(self, *mobs):
        result = super().add(*mobs)
        # Axis labels (and anything flagged face_camera) stay upright and facing
        # the viewer as the camera moves, instead of lying flat in the scene.
        for mob in mobs:
            for sub in mob.get_family():
                if getattr(sub, "face_camera", False):
                    sub.face_camera = False   # register once (this calls add again)
                    self.add_fixed_orientation_mobjects(sub)
        return result

    def view(self, phi: float | None = None, theta: float | None = None,
             zoom: float | None = None, run_time: float = 1.6):
        """Glide the camera to a new viewpoint. Angles in DEGREES (plain numbers):
        phi = tilt from straight down (0 = top view, 90 = side view), theta =
        compass direction (-90 = front)."""
        kw = {}
        if phi is not None:
            kw["phi"] = phi * DEGREES
        if theta is not None:
            kw["theta"] = theta * DEGREES
        if zoom is not None:
            kw["zoom"] = zoom
        self.move_camera(**kw, run_time=run_time)

    def orbit(self, seconds: float = 4.0, rate: float = 0.2):
        """Circle the camera around the scene for `seconds` so depth reads."""
        self.begin_ambient_camera_rotation(rate=rate)
        self.wait(seconds)
        self.stop_ambient_camera_rotation()


# ---------------------------------------------------------------------------
# Forgiving call signatures
# ---------------------------------------------------------------------------
# A plausible-but-wrong keyword (surface_plot(..., color=X) for colors=[X], a
# stray run_time= on a constructor) used to crash the scene with TypeError.
# Map the usual aliases to the real parameter and drop the rest: the call then
# does what was meant, or the closest thing, instead of losing the scene.

_ALIASES = {
    "color": ("colors", "color"), "colour": ("color", "colors"), "colors": ("color",),
    "fill_color": ("color", "colors"), "stroke_color": ("color",),
    "label": ("text",), "tex": ("text",), "name": ("text",),
    "res": ("resolution",), "samples": ("resolution",),
    "xrange": ("x_range",), "yrange": ("y_range",), "zrange": ("z_range",),
    "t_min_max": ("t_range",), "run_time": ("run_time",), "duration": ("run_time",),
    "time": ("seconds", "run_time"), "speed": ("rate",),
}


def _lenient(fn):
    params = inspect.signature(fn).parameters
    if any(p.kind is p.VAR_KEYWORD for p in params.values()):
        return fn
    names = set(params)

    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        for key in [k for k in kwargs if k not in names]:
            value = kwargs.pop(key)
            for target in _ALIASES.get(key, ()):
                if target in names and target not in kwargs:
                    if target == "colors" and not isinstance(value, (list, tuple)):
                        value = [value]
                    elif target == "color" and isinstance(value, (list, tuple)) and value:
                        value = value[0]
                    kwargs[target] = value
                    break
        return fn(*args, **kwargs)

    return wrapper


for _name in ("plane_axes", "plot_in", "tangent_line", "live_tangent", "secant_line", "riemann",
              "area_under", "live_plot", "label_at", "brace_label", "angle_mark", "right_angle",
              "vector", "grid_plane", "basis_vectors", "complex_plane", "trig_circle", "axes3d",
              "surface_plot", "revolve", "curve3d", "vector3d", "point3d", "live_value", "live_number",
              "glow", "pill", "tag", "pop_in", "rise_in", "bar_row", "graph_view"):
    globals()[_name] = _lenient(globals()[_name])

for _cls, _methods in ((_StudioMixin, ("title_card", "header", "caption", "highlight", "sweep", "reveal",
                                       "morph", "trace", "derive", "derive_steps", "refine", "apply_matrix",
                                       "apply_complex", "clear_stage", "outro", "fit")),
                       (_CameraMixin, ("focus", "unfocus")),
                       (Studio3DScene, ("view", "orbit"))):
    for _m in _methods:
        setattr(_cls, _m, _lenient(getattr(_cls, _m)))
