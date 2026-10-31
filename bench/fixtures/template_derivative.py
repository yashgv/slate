from manim import *
from motionkit import *
import numpy as np
import math

set_theme(background="#0f141a", palette=["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"])

class Scene1(StudioScene):
    # Compiled from the storyboard by the graph template (lib/templates.ts).
    def construct(self):
        NOTATION = {"h": "#fbbf24", "x": "#7dd3fc"}
        self.title_card("Why the derivative of x² is 2x", "Secants")
        f = lambda x: np.power(x, 2.0)
        axes = plane_axes(x_range=(0.0, 3.0, 0.5), y_range=(0.0, 10.0, 2.5), width=7.0, height=5.0, numbers=True).to_edge(LEFT, buff=0.6).shift(DOWN * 0.1)
        self.play(Create(axes), run_time=1.0)
        self.trace(axes, f, color="#7dd3fc", run_time=2.0)
        self.caption("Slide h toward 0.")
        a = 1.0
        h = ValueTracker(1.5)
        sec = secant_line(axes, f, a, h, color=accent(2))
        self.play(Create(sec[0]), pop_in(sec[1]), pop_in(sec[2]))
        quotient = tex("\\frac{f(1+h)-f(1)}{h} =", NOTATION)
        value = live_value(lambda: (f(a + h.get_value()) - f(a)) / h.get_value(), color=accent(2))
        readout = VGroup(quotient, value).arrange(RIGHT, buff=0.25).move_to(np.array([3.9, -0.9, 0.0]))
        self.play(Write(quotient), FadeIn(value))
        self.play(h.animate.set_value(0.03), run_time=3.0, rate_func=rate_functions.ease_in_out_cubic)
        self.sweep(sec[0], color=accent(2))
        self.wait(1.0)


class Scene2(StudioScene):
    # Compiled from the storyboard by the derivation template (lib/templates.ts).
    def construct(self):
        NOTATION = {"h": "#fbbf24", "x": "#7dd3fc"}
        self.header("The algebra")
        self.caption("As h goes to 0, the slope is 2.")
        result = self.derive_steps([
            ("\\frac{(1+h)^2-1}{h}", ""),
            ("\\frac{2h+h^2}{h}", "expand the square"),
            ("2+h", "cancel h"),
        ], colors=NOTATION, at=np.array([0.0, 0.2, 0.0]), width=9.5)
        self.outro("The derivative is the limit of secant slopes.")


