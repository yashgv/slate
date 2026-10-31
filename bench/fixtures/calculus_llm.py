from manim import *
from motionkit import *
import numpy as np
import math

set_theme(background="#0f141a", palette=["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"])
X, H, TAN = accent(0), accent(1), accent(2)
NOTATION = {"x": X, "h": H}

f = lambda x: x ** 2


class Scene1(StudioScene):
    def construct(self):
        self.header("Secants become a tangent")
        axes = plane_axes(x_range=(0, 3, 1), y_range=(0, 9, 3), numbers=True).to_edge(LEFT, buff=0.7)
        self.play(Create(axes), run_time=0.8)
        self.trace(axes, f, color=X, run_time=1.2)
        h = ValueTracker(1.5)
        sec = secant_line(axes, f, 1.0, h, color=TAN)
        self.play(Create(sec[0]), pop_in(sec[1]), pop_in(sec[2]))
        self.caption("Slide h toward 0.")
        self.play(h.animate.set_value(0.05), run_time=1.5)


class Scene2(StudioScene):
    def construct(self):
        self.header("The algebra")
        result = self.derive(
            r"\frac{(1+h)^2-1}{h}",
            r"\frac{2h+h^2}{h}",
            r"2+h",
            colors=NOTATION,
        )
        self.caption("As h goes to 0, the slope is 2.")
        self.wait(0.5)
