from manim import *
from motionkit import *
import numpy as np
import math

set_theme(background="#0f141a", palette=["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"])

class Scene1(StudioScene):
    # Compiled from the storyboard by the matrix template (lib/templates.ts).
    def construct(self):
        NOTATION = {}
        self.header("Shearing the plane")
        M = [[1, 1], [0, 1]]
        plane = grid_plane(x_range=(-10, 10, 1), y_range=(-8, 8, 1)).shift(LEFT * 2.5 + DOWN * 0.5)
        self.play(Create(plane), run_time=1.2)
        square = Polygon(plane.c2p(0, 0), plane.c2p(1, 0), plane.c2p(1, 1), plane.c2p(0, 1), stroke_width=2, color=accent(0)).set_fill(accent(0), opacity=0.35)
        ij = basis_vectors(plane)
        self.play(FadeIn(square), *[GrowArrow(g[0]) for g in ij], *[FadeIn(g[1]) for g in ij])
        mat = Matrix(M).scale(0.8).to_corner(UR, buff=0.6)
        mat.add_background_rectangle(color=THEME.background, opacity=0.85, buff=0.15)
        self.play(Write(mat))
        self.caption("i-hat stays put; j-hat leans over.")
        self.apply_matrix(M, plane, square, *ij)
        det = tex("\\det M = 1").next_to(mat, DOWN, buff=0.4)
        det.add_background_rectangle(color=THEME.background, opacity=0.85, buff=0.12)
        self.play(Write(det))
        self.sweep(square, color=accent(0))
        self.wait(1.0)


