from manim import *
from motionkit import *
import numpy as np
import math

set_theme(background="#0f141a", palette=["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"])

class Scene1(StudioScene):
    # Compiled from the storyboard by the card template (lib/templates.ts).
    def construct(self):
        NOTATION = {"x": "#7dd3fc"}
        self.title_card("Solving a linear equation", "A balance")
        self.caption("Which x keeps both sides equal?")
        self.wait(1.0)


class Scene2(StudioScene):
    # Compiled from the storyboard by the derivation template (lib/templates.ts).
    def construct(self):
        NOTATION = {"x": "#7dd3fc"}
        self.header("Undo each step")
        self.caption("Subtract 3, then divide by 2.")
        result = self.derive_steps([
            ("2x + 3 = 11", ""),
            ("2x = 8", "subtract 3 from both sides"),
            ("x = 4", "divide both sides by 2"),
        ], colors=NOTATION, at=np.array([0.0, 0.2, 0.0]), width=9.5)
        self.highlight(result, color=accent(2))
        self.wait(1.0)


class Scene3(StudioScene):
    # Compiled from the storyboard by the card template (lib/templates.ts).
    def construct(self):
        NOTATION = {"x": "#7dd3fc"}
        self.header("Check")
        self.caption("Check: 2 times 4 plus 3 is 11.")
        self.outro("Whatever you do to one side, do to the other.")


