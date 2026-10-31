from manim import *
from motionkit import *
import numpy as np
import math

set_theme(background="#0f141a", palette=["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"])

class Scene1(StudioScene):
    # Compiled from the storyboard by the derivation template (lib/templates.ts).
    def construct(self):
        NOTATION = {"x": "#7dd3fc"}
        self.header("Complete the square")
        self.caption("Half of 6 is 3, and 3 squared is 9.")
        result = self.derive_steps([
            ("x^2 + 6x + 5", ""),
            ("x^2 + 6x + 9 - 4", "add and subtract 9"),
            ("(x+3)^2 - 4", "factor the perfect square"),
        ], colors=NOTATION, at=np.array([0.0, 0.2, 0.0]), width=9.5)
        self.wait(1.0)


