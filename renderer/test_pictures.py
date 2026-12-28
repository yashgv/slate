"""python -m unittest test_pictures  (from renderer/; needs manim)

Every picture scene, drawn for real in the renderer's check mode: no crash, no
layout problem, in a wide frame and a tall one. These scenes are Slate's own
code, so one that fails here would otherwise be "repaired" by a model.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest import mock

HERE = Path(__file__).parent

NODES = [("s", "Sun", "sun"), ("o", "Ocean", "sea"), ("v", "Vapour", "cloud"), ("r", "Rain", "token"), ("m", "Mountain", "mountain")]
LINKS = [("s", "o", "sun"), ("o", "v", "drop"), ("v", "r", ""), ("r", "m", "drop"), ("m", "o", "drop"), ("s", "r", "")]
FLOW = "[" + ", ".join(repr({"id": i, "label": n, "prop": p}) for i, n, p in NODES) + "], [" \
    + ", ".join(repr({"from": a, "to": b, "label": "One step.", "carry": c}) for a, b, c in LINKS) + "]"
MOVERS = [{"name": "Bus", "prop": "bus", "start": 0, "speed": 40, "delay": 0},
          {"name": "Car", "prop": "car", "start": 0, "speed": 80, "delay": 1}]
APART = [{"name": "Walk", "prop": "runner", "start": 0, "speed": 5, "delay": 0}]

EVENTS = [dict(label=n, value=v, text2=w, text=t) for n, v, w, t in [
    ("Germany invades Poland", 1939.67, "Sept 1939", "Britain and France declare war two days later."), ("Fall of France", 1940.46, "June 1940", ""),
    ("Pearl Harbor", 1941.93, "Dec 1941", "The USA joins the war."), ("D-Day", 1944.43, "June 1944", ""), ("War ends", 1945.67, "Sept 1945", "")]]
YEARS = [dict(label=str(y), at=y, value=v) for y, v in ((1800, 1), (1900, 1.6), (1950, 2.5), (2000, 6.1), (2025, 8.2))]
ROWS = [dict(label=n, value=v, text="One short line.") for n, v in (("Rainforest", 2200), ("London", 600), ("Desert", 100))]
PAIRS = [dict(label="Rain a year", value=2200, value2=100), dict(label="Plants", text="Tall trees in layers", text2="Few, spaced far apart"), dict(label="Nights", text="Warm", text2="Cold")]
PLACED = [dict(label=n, value=v, prop=p) for n, v, p in (("Stomach acid", 1.5, "flask"), ("Lemon juice", 2, "apple"), ("Pure water", 7, "drop"), ("Soap", 10, ""), ("Bleach", 13, ""))]
TOLD = [dict(label=n, text="A plain sentence about this one.") for n in ("Pharaoh", "Officials and priests", "Scribes", "Merchants", "Farmers")]

SCENES = {
    "Balance": "picturekit.balance(self, 3, 4, 1, 10)",
    "Journey": f"picturekit.journey(self, {MOVERS}, 3)",
    "Alone": f"picturekit.journey(self, {APART}, 3)",
    "Throw": "picturekit.throw(self, 5, 20, 10)",
    "Fill": "picturekit.fill(self, 60, 12, 8, 2)",
    "Drain": "picturekit.fill(self, 60, 45, 1, 10)",
    "Blocks": "picturekit.blocks(self, 4, 3, 3)",
    "Tiles": "picturekit.tiles(self, 2, 5)",
    "Add": "picturekit.fraction(self, 1, 2, 2, 5, '+')",
    "Minus": "picturekit.fraction(self, 3, 4, 1, 6, '-')",
    "Line": f"picturekit.flow(self, {FLOW})",
    "Cycle": f"picturekit.flow(self, {FLOW}, 'cycle')",
    "Timeline": f"atlas.timeline(self, {EVENTS})",
    "ChartLine": f"atlas.chart(self, {YEARS}, 'line', 'billion people')",
    "ChartBars": f"atlas.chart(self, {ROWS}, 'bars', 'mm')",
    "Ring": f"atlas.layers(self, {ROWS}, 'ring', 'km')",
    "Stack": f"atlas.layers(self, {ROWS}, 'stack', 'm')",
    "Compare": f"atlas.compare(self, dict(label='Rainforest', prop='tree'), dict(label='Desert', prop='sun'), {PAIRS}, 'mm')",
    "CompareDrawn": "atlas.compare(self, dict(label='Before'), dict(label='After', prop='factory'), [dict(label='Travel', text='Riding horses', text2='Railways', prop='horse', prop2='steamtrain'), "
                    "dict(label='Homes', text='Farms', text2='Growing cities with many people', prop='farm', prop2='city')])",
    "Scale": f"atlas.spectrum(self, {PLACED}, 0, 14)",
    "Pyramid": f"atlas.pyramid(self, {TOLD})",
    "Causes": f"atlas.causes(self, {TOLD})",
    "Percent": "atlas.percent(self, 80, 30)",
    "PercentOdd": "atlas.percent(self, 60, 17)",
    "Place": "atlas.place(self, 347)",
    "PlaceBig": "atlas.place(self, 989)",
    "PlaceZero": "atlas.place(self, 205)",
    "NumberLine": "atlas.numberline(self, -5, [8, -6])",
    "Mean": "atlas.mean(self, [2, 7, 3, 8])",
    "Triangle": "atlas.triangle(self, 60, 50)",
    "Bits": "atlas.bits(self, 200)",
    "Search": "atlas.search(self, 16, 14)",
    "Cipher": "atlas.cipher(self, 'HELLO', 3)",
    "Loop": "atlas.loop(self, 6, 'star')",
    "Circuits": "atlas.circuit(self, 3, 'both')",
    "Parallel": "atlas.circuit(self, 2, 'parallel')",
    "Balanced": "atlas.forces(self, [dict(label='Weight', value=10, text='down', caption='Gravity.'), dict(label='Push of the table', value=10, text='up')], 'book')",
    "Unbalanced": "atlas.forces(self, [dict(label='Engine', value=900, text='right'), dict(label='Air and friction', value=400, text='left')], 'car')",
    "Wave": "atlas.wave(self, 1, 2, 2, 5)",
    "DayNight": "atlas.daynight(self)",
    "Particles": "atlas.particles(self)",
    **{f"Diagram{n.title()}": f"diagrams.diagram(self, '{n}')" for n in ("plantcell", "volcano", "river", "circulation", "leaf", "earth", "atom", "moon", "atmosphere", "pond", "computer", "market", "story")},
}


SLOW = ("Cipher", "Search", "Tiles", "Balance", "Throw", "DiagramPlantcell", "Bits", "Cycle")
GROUPS = 8   # Manim processes per frame shape; each draws its share of the scenes


def draw(names: list[str], tall: bool):
    """Draw some of the scenes in one Manim process: (names, tall, output, {name: issues})."""
    with tempfile.TemporaryDirectory(prefix="slate-pic-", ignore_cleanup_errors=True) as d:
        work = Path(d)
        width, height = ("8", "14.222") if tall else ("14.222", "8")
        (work / "manim.cfg").write_text(f"[CLI]\nframe_width = {width}\nframe_height = {height}\n", encoding="utf-8")
        script = ("from manim import *\nfrom motionkit import *\nimport motionkit, picturekit, atlas, diagrams\n"
                  "motionkit._COST_SAMPLE_BUDGET = 0.5   # measure a few frames, not every one\n")
        for name in names:
            script += f"class {name}(StudioScene):\n    def construct(self):\n        self.header('A title')\n        {SCENES[name]}\n"
        (work / "scene.py").write_text(script, encoding="utf-8")
        env = {**os.environ, "SLATE_CHECK": "1", "SLATE_AUDIT_DIR": "audit", "PYTHONIOENCODING": "utf-8",
               "PYTHONPATH": str(HERE), "SLATE_KIT_DIR": str(HERE)}
        # Relative paths: LaTeX cannot write into a folder with a space in its name.
        run = subprocess.run([sys.executable, "-m", "manim", "render", "-s", "--resolution", "108,192" if tall else "192,108",
                              "--disable_caching", "--progress_bar", "none", "--media_dir", "media", "scene.py", *names],
                             cwd=work, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
        found = {n: json.loads(f.read_text(encoding="utf-8")) for n in names if (f := work / "audit" / f"{n}.json").exists()}
        return names, tall, (run.stdout + run.stderr)[-1500:], found


@unittest.skipUnless(shutil.which("manim"), "manim is not installed")
class Pictures(unittest.TestCase):
    def test_every_picture_draws_cleanly(self):
        # The slow ones first, so that no process gets two of them.
        order = sorted(SCENES, key=lambda n: n not in SLOW)
        jobs = [(order[g::GROUPS], tall) for g in range(GROUPS) for tall in (False, True)]
        with ThreadPoolExecutor(max(2, min(len(jobs), (os.cpu_count() or 2) // 2))) as pool:
            results = list(pool.map(lambda j: draw(*j), jobs))
        for names, tall, output, found in results:
            for name in names:
                with self.subTest(picture=name, tall=tall):
                    self.assertIn(name, found, output)
                    self.assertEqual(found[name], [])

    def test_drawing_leaves_the_art_folder_alone(self):
        self.assertEqual([f.name for f in (HERE / "art").glob("*_.svg")], [])


class Powers(unittest.TestCase):
    def test_words_get_raised_digits_and_formulas_stay_latex(self):
        import motionkit
        self.assertEqual(motionkit._as_text("a^2 + b^{10}"), "a\u00b2 + b\u00b9\u2070")
        with mock.patch.object(motionkit, "MathTex") as formula:
            motionkit.tex("10 + 15t - 5t^2")
        self.assertIn("5t^2", "".join(formula.call_args.args).replace(" ", ""))


if __name__ == "__main__":
    unittest.main()
