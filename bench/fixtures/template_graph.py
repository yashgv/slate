from manim import *
from motionkit import *
import numpy as np
import math

set_theme(background="#0f141a", palette=["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"])

class Scene1(StudioScene):
    # Compiled from the storyboard by the graph template (lib/templates.ts).
    def construct(self):
        NOTATION = {"a": "#f472b6"}
        self.header("Stretching a parabola")
        f = lambda x: (1.0 * np.power(x, 2.0))
        axes = plane_axes(x_range=(-3.0, 3.0, 1.0), y_range=(-9.0, 9.0, 3.0), width=7.0, height=5.0, numbers=True).to_edge(LEFT, buff=0.6).shift(DOWN * 0.1)
        self.play(Create(axes), run_time=1.0)
        self.trace(axes, f, color=accent(0), run_time=2.0)
        self.caption("As a shrinks the curve opens; below zero it flips.")
        k = ValueTracker(1.0)
        curve = live_plot(axes, lambda x: (k.get_value() * np.power(x, 2.0)), color=accent(2))
        value = live_number(k, color=accent(2))
        readout = VGroup(tex("a ="), value).arrange(RIGHT, buff=0.25).move_to(np.array([3.9, -0.9, 0.0]))
        self.play(FadeIn(curve), FadeIn(readout))
        self.play(k.animate.set_value(-1.0), run_time=3.0, rate_func=rate_functions.ease_in_out_sine)
        eqs = VGroup(tex("y = a x^2", NOTATION)).arrange(DOWN, buff=0.35)
        if eqs.width > 5.0:
            eqs.scale_to_fit_width(5.0)
        eqs.move_to(np.array([3.9, 1.0, 0.0]))
        self.reveal(*eqs)
        self.wait(1.0)


