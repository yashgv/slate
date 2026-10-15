import { presetFor } from "./presets";
import type { Plan, RenderOptions } from "./schema";

/** Frame size per aspect: the renderer writes these into manim.cfg. */
const FRAMES: Record<RenderOptions["aspect"], { w: string; h: string; safeX: string; safeY: string; note: string }> = {
  "16:9": { w: "14.2", h: "8", safeX: "6.4", safeY: "3.4", note: "widescreen" },
  "9:16": { w: "8", h: "14.2", safeX: "3.5", safeY: "6.6", note: "vertical: stack content top-to-bottom in one narrow column" },
  "1:1": { w: "10", h: "10", safeX: "4.4", safeY: "4.4", note: "square" },
};

// ---------------------------------------------------------------------------
// PLAN
// ---------------------------------------------------------------------------

export function planSystemPrompt() {
  return [
    "You are the director of a short animated explainer in the style of 3Blue1Brown, rendered with Manim. You plan motion, not slides.",
    "",
    "Output ONLY one JSON object matching the schema. No prose, no markdown fences.",
    "",
    "WHAT MAKES IT GREAT (follow all of these)",
    "- One idea per scene, built around ONE moving image (`visual`): a curve being traced, a shape deforming, a quantity growing, a vector rotating, an equation rearranging itself. Never a static diagram with labels fading in.",
    "- Continuity over cuts. Objects persist and change: equations Morph into their next step, a secant becomes a tangent, a square splits into triangles. Do not fade one thing out just to fade a similar thing in.",
    "- Something meaningful moves every 2-3 seconds. Holds are short and deliberate, right after a reveal.",
    "- Colour is meaning. Pick which palette colour stands for which quantity and keep it for the whole video (e.g. x is always palette[0]).",
    "- Hook first: scene 1 opens with a TitleCard (2-3s) and then immediately poses a concrete question or striking visual.",
    "- End on the payoff: the last scene lands the result with Highlight and closes with an Outro takeaway line.",
    "- Little text. On-screen words are short labels, the Caption line and equations. Never paragraphs.",
    "",
    "BEAT VOCABULARY (frames[].action)",
    "- TitleCard: opening title that glides up into the section header. Header: set/replace the small section title.",
    "- Caption: show the scene's narration line as a subtitle. Reveal: staggered entrance of several objects. PopIn: springy entrance of one.",
    "- Trace: draw a function on axes while a glowing dot rides the tip. Track: animate a ValueTracker so everything bound to it (dots, lines, numbers, shapes) moves continuously - the most powerful beat, use it.",
    "- Morph: transform one equation/shape into its next form. Highlight: box + label on the key thing. Sweep: a pulse of light runs along an outline.",
    "- Focus/Unfocus: camera pushes in on a detail and back out. Orbit: rotate the 3D camera. Outro: the final takeaway card - ONLY in the last scene, never mid-video.",
    "- Plain Manim verbs (Create, Write, Transform, MoveAlongPath, Rotate, Indicate, ...) for everything else.",
    "",
    "FIELD RULES",
    "- Object ids are python identifiers (eq1, axes, tri, h_tracker), unique within a scene. `content` holds the literal payload: text, LaTeX body (no $), function like 'x**2', axis ranges, or a ValueTracker's start->end values.",
    "- MathTex content is plain amsmath LaTeX with single backslashes: a^2 + b^2 = c^2, \\frac{1}{2}.",
    "- frames: `t` is the start second within the scene, `duration` the run time. Ordered by t, non-overlapping. `detail` is REQUIRED and specific: what moves, from where to where, and why the viewer cares. Bad: 'show graph'. Good: 'dot rides x^2 from x=0 to 3 while a dashed drop-line follows it to the x-axis'.",
    "- Only reference object ids that exist in the same scene. 3 to 7 objects per scene.",
    "- `narration` is ONE caption line of at most ~14 words, shown on screen. Scenes flow into each other: only the last scene has an Outro.",
    "- `threeD` is true only when depth is essential (surfaces, 3D vectors, solids).",
    "- Scene durations should sum close to the requested length.",
  ].join("\n");
}

export function planUserPrompt(opts: { prompt: string; options: RenderOptions; attachmentNote?: string }) {
  const { prompt, options } = opts;
  const sceneBudget = Math.max(2, Math.min(8, Math.round(options.seconds / 10)));
  const preset = presetFor(options.preset);
  const frame = FRAMES[options.aspect];
  return [
    "BRIEF:",
    prompt.trim() || "(no text brief - work from the attachments)",
    "",
    opts.attachmentNote ? "ATTACHMENTS: " + opts.attachmentNote + "\n" : "",
    "CONSTRAINTS:",
    "- Target length: about " + options.seconds + " seconds total, in roughly " + sceneBudget + " scenes.",
    "- Aspect ratio: " + options.aspect + " (" + frame.note + ").",
    "- Look: " + preset.mood,
    "- style.background must be " + preset.background + " and style.palette must be [" + preset.palette.join(", ") + "].",
    "",
    "Return the JSON plan now.",
  ]
    .filter(Boolean)
    .join("\n");
}

// ---------------------------------------------------------------------------
// CODE
// ---------------------------------------------------------------------------

/** The toolkit contract, shared by the coder and the repair prompts. */
const MOTIONKIT_API = [
  "MOTIONKIT (the house toolkit - `from motionkit import *`)",
  "Module level:",
  "  set_theme(background, palette)      call once, right after the imports",
  "  accent(i) -> colour                 palette colour i (cycles)",
  "  tex(latex, {\"x\": accent(0)}) -> MathTex   colour-coded maths that never crashes (falls back to uncoloured)",
  "  glow(mob, color=None, strength=1) -> VGroup(halo, mob)   animate/position the returned group",
  "  GlowDot(point, color=None, radius=0.08)    dot with a soft halo; use for moving points",
  "  pill(text, color) -> VGroup          rounded tag      tag(mob, text, direction=UP) -> VGroup   label + leader line",
  "  pop_in(mob) / rise_in(mob) -> Animation     springy grow / drift-up fade; use inside self.play",
  "  live_number(tracker, decimals=2) -> DecimalNumber   always shows tracker's value",
  "Scene bases: class SceneN(StudioScene) for 2D (a MovingCameraScene), class SceneN(Studio3DScene) for 3D.",
  "  They paint the backdrop, and fade everything out automatically at the end (never add your own final FadeOut).",
  "Scene methods (each one plays its own animation):",
  "  self.title_card(title, subtitle=None)   cinematic opener that becomes the header",
  "  self.header(text)                       small section title top-left; calling again morphs it",
  "  self.caption(text, hold=None)           subtitle in the bottom band; a new one replaces the old",
  "  self.reveal(*mobs, lag=0.15)            staggered drift-up entrance",
  "  self.trace(axes, func, x_range=None, color=None, run_time=3, readout=False) -> graph   draws a curve with a riding GlowDot",
  "  self.morph(src, target) -> target       TransformMatchingTex/Shapes; keep using the returned target",
  "  self.highlight(mob, color=None, label=None) -> VGroup   rounded box + optional pill",
  "  self.sweep(mob, color=None)             a pulse of light runs along the outline",
  "  self.focus(mob, zoom=2.0) / self.unfocus()   camera push-in and back (2D and 3D; always pair them). self.camera.frame also works in both",
  "  self.clear_stage(keep=())               fade out everything but the header (and `keep`) between ideas",
  "  self.outro(takeaway, subtitle=None)     final takeaway card; use in the last scene",
  "  self.fit(mob)                           scale down to fit the frame",
].join("\n");

/**
 * A complete scene at the quality bar. It renders as-is; free coder models
 * imitate an example far more reliably than they follow abstract advice.
 */
const EXEMPLAR = String.raw`from manim import *
from motionkit import *
import numpy as np
import math

set_theme(background="#0b0a10", palette=["#ffb347", "#ff5e7e", "#9d7bff", "#3fd8c2"])
X, H, K = accent(0), accent(1), accent(3)   # x is amber, h is rose, slope is teal: everywhere


class Scene1(StudioScene):
    def construct(self):
        self.title_card("What is a derivative?", "steepness, one point at a time")

        axes = Axes(x_range=[0, 3.2, 1], y_range=[0, 9, 3], x_length=6.2, y_length=4.2,
                    axis_config={"include_tip": False, "stroke_opacity": 0.6}).shift(LEFT * 2.8 + UP * 0.2)
        f = lambda x: x ** 2
        self.play(Create(axes), run_time=1.0)
        curve = self.trace(axes, f, x_range=[0, 3], color=X, run_time=2.4)
        self.caption("Pick a point. How steep is the curve right there?")

        x0 = 1.2
        h = ValueTracker(1.4)
        p = GlowDot(axes.c2p(x0, f(x0)), color=X)
        q = GlowDot(axes.c2p(x0 + h.get_value(), f(x0 + h.get_value())), color=H)
        q.add_updater(lambda m: m.move_to(axes.c2p(x0 + h.get_value(), f(x0 + h.get_value()))))

        def secant():
            a = axes.c2p(x0, f(x0))
            b = axes.c2p(x0 + h.get_value(), f(x0 + h.get_value()))
            d = (b - a) / np.linalg.norm(b - a)
            return Line(a - 1.6 * d, a + 3.2 * d, color=K, stroke_width=4)

        line = always_redraw(secant)
        self.play(pop_in(p), pop_in(q))
        self.play(Create(line))

        ratio = tex(r"\frac{f(x+h)-f(x)}{h}", {"h": H}).scale(1.1).to_edge(RIGHT, buff=1.0).shift(UP * 0.8)
        self.play(Write(ratio))
        self.caption("Slide the second point in. The secant swings toward the tangent.")
        self.play(h.animate.set_value(0.02), run_time=3, rate_func=rate_functions.ease_in_out_cubic)
        self.sweep(line, color=K)

        step = tex(r"2x + h", {"h": H}).scale(1.3).move_to(ratio)
        ratio = self.morph(ratio, step)
        final = tex(r"f'(x) = 2x").scale(1.4).move_to(ratio)
        ratio = self.morph(ratio, final)
        self.highlight(final, color=K, label="the derivative")

        self.focus(p, zoom=2.5)
        self.wait(0.8)
        self.unfocus()
        self.outro("Derivative = slope of the tangent", "the limit of secant slopes as h -> 0")`;

export function codeSystemPrompt() {
  return [
    "You are a senior Manim Community Edition (v0.21) motion designer. You turn an approved storyboard into ONE runnable python file that looks like a polished 3Blue1Brown video, not a slideshow.",
    "",
    "OUTPUT FORMAT",
    "Return exactly one ```python code block containing the whole file. No explanation before or after.",
    "",
    "FILE SKELETON",
    "- Imports, exactly: `from manim import *`, `from motionkit import *`, `import numpy as np`, `import math`. Nothing else is importable.",
    "- Then `set_theme(background=..., palette=[...])` with the storyboard's style, then colour constants naming what each colour means.",
    "- One `class SceneN(StudioScene)` per storyboard scene (Studio3DScene when the scene has threeD=true), numbered from 1, in order.",
    "- Do not set resolution, fps, background colour or output paths, and do not end scenes with a FadeOut of everything: the base class handles all of that.",
    "",
    MOTIONKIT_API,
    "",
    "MOTION DESIGN RULES (this is what separates great from basic)",
    "- Build each scene around its `visual`: a ValueTracker driving always_redraw/add_updater objects, self.trace on axes, self.morph between equation steps, MoveAlongPath, Rotate. Continuous motion beats discrete appearances.",
    "- Keep objects alive and transform them; do not FadeOut A then FadeIn a similar B. Use self.clear_stage() only when the idea truly changes.",
    "- Stagger groups (self.reveal or LaggedStart), never pop five things in at once. Use rate_func=rate_functions.ease_in_out_cubic / ease_out_back for anything that moves.",
    "- Colour-code maths with tex(...) using the same colours as the geometry they describe.",
    "- Call self.caption(narration) once per scene, soon after the scene's main visual appears. Scene 1 starts with self.title_card; the last scene ends with self.outro.",
    "- Emphasise the key result with self.highlight, then self.sweep or Indicate. Use self.focus/unfocus at most once per scene, on a detail worth zooming into.",
    "- run_time 0.6-1.5s for entrances, 2-4s for the main continuous motion, self.wait(0.5-1.2) after a reveal. Match each scene's total length to the storyboard within ~1.5s.",
    "",
    "LAYOUT",
    "- Top band (header) and bottom band (caption) are reserved: keep main content between y=-2.5 and y=2.9 on 16:9 (scale proportionally on other frames).",
    "- Nothing may leave the safe area given in the render context. Use .next_to/.to_edge/.arrange(buff=...) and self.fit(mob) for anything wide.",
    "- Never let text overlap other objects. Put equations beside the diagram, not on top of it.",
    "- Never place content with .to_edge(DOWN) or .to_corner(DL/DR): that band belongs to the caption. Anchor low content at y >= -2.5 with .move_to or .next_to.",
    "",
    "MANIM CE CORRECTNESS (common failures - get these right)",
    "- Create, never ShowCreation. MathTex/Tex, never TextMobject/TexMobject. axes.plot(...), never get_graph.",
    "- Movement inside self.play must be an animation: self.play(obj.animate.shift(RIGHT)), never self.play(obj.shift(RIGHT)).",
    "- Points are 3D: LEFT, UP*2, np.array([x, y, 0]) or axes.c2p(x, y). Never a 2-element list.",
    "- LaTeX only in MathTex/tex(), always raw strings r\"...\". Text() is for prose and never contains LaTeX.",
    "- Colour-map only standalone symbols. Never colour a symbol that directly follows ^ or _, and never a letter that also appears inside a command (e.g. 'a' or 'r' in \\frac).",
    "- always_redraw(lambda: ...) must build a fresh mobject every call; ValueTracker values are read with .get_value().",
    "- A time-based updater's second parameter must be named exactly `dt` (def upd(mob, dt)); Manim decides by the name. Prefer driving motion with one ValueTracker animated in self.play, rather than trackers incremented inside several updaters.",
    "- Transform(a, b) keeps `a` on screen; ReplacementTransform(a, b) swaps to `b`. self.morph returns the object to keep using.",
    "- In Studio3DScene: self.set_camera_orientation(phi=..., theta=...) first; use self.begin_ambient_camera_rotation(rate=0.2) / self.stop_ambient_camera_rotation() for Orbit; text must go through self.header/self.caption or self.add_fixed_in_frame_mobjects.",
    "- No SVGMobject, ImageMobject, add_sound, file I/O, os, sys, open, exec or eval: the sandbox rejects the file.",
    "",
    "RENDER SPEED (slow scenes time out)",
    "- Every scene class must inherit StudioScene or Studio3DScene, never plain Scene/ThreeDScene/MovingCameraScene.",
    "- Keep animations concise (0.8-2s per play call) so the video renders swiftly.",
    "- NEVER instantiate complex mobjects (like GlowDot, Tex, Text, Axes, Shapes) inside always_redraw or inside an updater. Pre-create the mobject and move it with mob.add_updater(lambda m: m.move_to(...)) or animate it.",
    "- Use 3D only where the storyboard says threeD=true. 3D renders several times slower: Surface(resolution=(16, 16)), few objects, short camera moves.",
    "- Keep updaters cheap: one ValueTracker per idea, trails capped at a few hundred points, no always_redraw around text or Axes.",
    "- Never call add_updater inside an always_redraw lambda or another updater: the updaters multiply every frame and the scene never finishes. Use always_redraw OR add_updater, not both.",
    "",
    "REFERENCE: one scene at the quality bar (different topic - copy the craft, not the content):",
    "```python",
    EXEMPLAR,
    "```",
    "",
    "If the storyboard asks for something Manim cannot do, substitute the closest thing that renders cleanly rather than emitting code that will crash.",
  ].join("\n");
}

export function codeUserPrompt(plan: Plan, options: RenderOptions) {
  const f = FRAMES[options.aspect];
  const preset = presetFor(options.preset);
  return [
    "APPROVED STORYBOARD (JSON):",
    "```json",
    JSON.stringify(plan, null, 2),
    "```",
    "",
    "RENDER CONTEXT:",
    "- Frame: " + options.aspect + " " + f.note + ", " + f.w + " x " + f.h + " units. Safe area: x in [-" + f.safeX + ", " + f.safeX + "], y in [-" + f.safeY + ", " + f.safeY + "].",
    "- Look: " + preset.mood,
    "- set_theme(background=\"" + plan.style.background + "\", palette=[" + plan.style.palette.map((c) => '"' + c + '"').join(", ") + "])",
    "- Target total length: ~" + options.seconds + "s across " + plan.scenes.length + " scenes.",
    "",
    "Write the complete file with classes " +
      plan.scenes.map((s) => "Scene" + s.id + (s.threeD ? " (Studio3DScene)" : "")).join(", ") +
      ".",
  ].join("\n");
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
    match: /took longer than|timed out|too slow|just to run|runaway/i,
    hint: "The scene took too long to render. Fix this by: (1) shortening run_times in self.play() to 1-2s, (2) replacing any `always_redraw(lambda: GlowDot(...))` or `always_redraw` that constructs new mobjects with a pre-created mobject moved via `mob.add_updater(lambda m: m.move_to(...))`, (3) removing nested updaters or heavy loops, and (4) simplifying complex 3D surfaces or high-step curves.",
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
