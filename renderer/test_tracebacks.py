"""python -m unittest test_tracebacks  (from renderer/; stdlib only, no Manim needed)"""

import unittest

from tracebacks import compact_traceback

SCRIPT = "\n".join(f"# line {i}" for i in range(1, 112)) + "\n" + \
    "        self.play(dot.animate.move_to(ax.c2p(1, 3, 0)), Transform(z_display, z_check1), run_time=2.0)\n"

# The shape Manim prints: a box of frames with code cut at the edge, then the exception.
RICH = """╭───────────────────── Traceback (most recent call last) ──────────────────────╮
│ /opt/venv/lib/python3.14/site-packages/manim/cli/render/commands.py:125 in   │
│ render                                                                       │
│                                                                              │
│ /tmp/slate-k2j/scene.py:112 in construct                                     │
│                                                                              │
│ ❱ 112 │   │   self.play(dot.animate.move_to(ax.c2p(1, 3, 0)), Transform(z_di │
│                                                                              │
│ /tmp/slate-k2j/motionkit.py:1010 in play                                     │
│                                                                              │
│ /opt/venv/lib/python3.14/site-packages/manim/scene/scene.py:1382 in          │
│ play_internal                                                                │
│                                                                              │
│ /opt/venv/lib/python3.14/site-packages/manim/utils/bezier.py:1064 in         │
│ interpolate                                                                  │
╰──────────────────────────────────────────────────────────────────────────────╯
ValueError: operands could not be broadcast together with shapes (76,3) (80,3)
"""


class CompactTraceback(unittest.TestCase):
    def test_keeps_the_scripts_own_line_in_full(self):
        out = compact_traceback(RICH, SCRIPT)
        self.assertIn("scene.py line 112 in construct: self.play(dot.animate.move_to(ax.c2p(1, 3, 0)), "
                      "Transform(z_display, z_check1), run_time=2.0)", out)

    def test_ends_with_the_exception(self):
        out = compact_traceback(RICH, SCRIPT)
        self.assertTrue(out.endswith("ValueError: operands could not be broadcast together with shapes (76,3) (80,3)"))

    def test_library_frames_are_one_line_each_and_wrapped_names_are_read(self):
        out = compact_traceback(RICH, SCRIPT)
        self.assertIn("... manim/scene/scene.py:1382 in play_internal", out)
        self.assertIn("... manim/utils/bezier.py:1064 in interpolate", out)
        self.assertNotIn("manim/scene/scene.py line", out)   # the library's scene.py is not the script
        self.assertLess(len(out), len(RICH) / 2)

    def test_plain_errors_are_left_to_the_caller(self):
        self.assertIsNone(compact_traceback("NameError: name 'x' is not defined", SCRIPT))


if __name__ == "__main__":
    unittest.main()
