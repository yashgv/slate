from manim import *
from motionkit import *
import numpy as np
import math

set_theme(background="#0f141a", palette=["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"])

class Scene1(StudioScene):
    # Compiled from the storyboard by the riemann template (lib/templates.ts).
    def construct(self):
        NOTATION = {}
        self.header("Rectangles refine")
        f = lambda x: np.power(x, 2.0)
        axes = plane_axes(x_range=(0.0, 2.2, 0.5), y_range=(0.0, 6.0, 2.0), width=7.0, height=5.0, numbers=True).to_edge(LEFT, buff=0.6).shift(DOWN * 0.1)
        self.play(Create(axes), run_time=1.0)
        self.trace(axes, f, color=accent(0), run_time=1.6)
        self.caption("Double the rectangles; the gap shrinks.")
        rects = self.refine(axes, f, 0.0, 2.0, ns=(4, 8, 16, 32))
        readout = VGroup(tex("S_{32} = 2.54"), tex("\\text{area} \\approx 2.67")).arrange(DOWN, buff=0.3).move_to(np.array([3.9, -0.9, 0.0]))
        self.reveal(*readout)
        eqs = VGroup(tex("\\int_0^2 x^2\\,dx = \\frac{8}{3}", NOTATION)).arrange(DOWN, buff=0.35)
        if eqs.width > 5.0:
            eqs.scale_to_fit_width(5.0)
        eqs.move_to(np.array([3.9, 1.0, 0.0]))
        self.reveal(*eqs)
        self.wait(1.0)


