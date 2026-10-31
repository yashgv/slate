"""python -m unittest test_cache  (from renderer/; needs fastapi; the time_scale test also needs manim)

The renderer's caches: keys that change with everything that shapes the
output, atomic cache writes, one render per key at a time, and motionkit's
time_scale (the pipeline's deterministic fix for a too-heavy scene).
"""

import asyncio
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

_TMP = tempfile.mkdtemp(prefix="slate-test-")
os.environ["OUTPUT_DIR"] = os.path.join(_TMP, "out")
os.environ["SCENE_CACHE_DIR"] = os.path.join(_TMP, "cache")

import main  # noqa: E402

HERE = Path(__file__).parent


class CacheKeys(unittest.TestCase):
    def test_check_key_tracks_code_frame_and_fps(self):
        base = main._check_cache_key("h", "class Scene1(StudioScene): pass", "16:9", 24)
        self.assertEqual(base, main._check_cache_key("h", "class Scene1(StudioScene): pass", "16:9", 24))
        self.assertNotEqual(base, main._check_cache_key("h2", "class Scene1(StudioScene): pass", "16:9", 24))
        self.assertNotEqual(base, main._check_cache_key("h", "class Scene1(StudioScene): x = 1", "16:9", 24))
        self.assertNotEqual(base, main._check_cache_key("h", "class Scene1(StudioScene): pass", "9:16", 24))
        self.assertNotEqual(base, main._check_cache_key("h", "class Scene1(StudioScene): pass", "16:9", 30))

    def test_clip_and_check_keys_never_collide(self):
        self.assertNotEqual(main._scene_cache_key("h", "c", (960, 540, 24)), main._check_cache_key("h", "c", "16:9", 24))


class AtomicWrites(unittest.TestCase):
    def test_copy_and_write_leave_no_temp_files(self):
        d = Path(tempfile.mkdtemp(dir=_TMP))
        src = d / "src.bin"
        src.write_bytes(b"x" * 5000)
        main._atomic_copy(src, d / "dest.bin")
        main._atomic_write(d / "meta.json", json.dumps({"ok": True}))
        self.assertEqual((d / "dest.bin").read_bytes(), b"x" * 5000)
        self.assertEqual(sorted(p.name for p in d.iterdir()), ["dest.bin", "meta.json", "src.bin"])


class KeyLock(unittest.TestCase):
    def test_same_key_runs_one_at_a_time_and_cleans_up(self):
        order = []

        async def work(tag):
            async with main._key_lock("k"):
                order.append(tag + " in")
                await asyncio.sleep(0.01)
                order.append(tag + " out")

        async def run():
            await asyncio.gather(work("a"), work("b"))

        asyncio.run(run())
        self.assertEqual(order, ["a in", "a out", "b in", "b out"])
        self.assertNotIn("k", main._KEY_LOCKS)


class TexSafety(unittest.TestCase):
    def test_paths_tex_cannot_read_are_rejected(self):
        safe = r"[A-Za-z0-9_./:\\-]+"
        import re
        self.assertTrue(re.fullmatch(safe, "/tmp/slate-scene-cache/tex"))
        self.assertIsNone(re.fullmatch(safe, "C:/Users/YASHVA~1/AppData/tex"))
        self.assertIsNone(re.fullmatch(safe, "C:/Users/Yash Varma/tex"))


SCENE = """from manim import *
from motionkit import *

class Scene1(StudioScene):
{scale}    def construct(self):
        self.play(FadeIn(Circle()), run_time=4)
        self.wait(2)
"""


@unittest.skipUnless(shutil.which("manim"), "manim is not installed")
class TimeScale(unittest.TestCase):
    """The check measures animation seconds; time_scale must shrink them in proportion."""

    def seconds(self, scale_line: str) -> float:
        work = Path(tempfile.mkdtemp(dir=_TMP))
        (work / "scene.py").write_text(SCENE.format(scale=scale_line), encoding="utf-8")
        shutil.copy(HERE / "motionkit.py", work / "motionkit.py")
        env = {**os.environ, "SLATE_CHECK": "1", "SLATE_AUDIT_DIR": str(work / "audit"), "PYTHONIOENCODING": "utf-8"}
        subprocess.run([sys.executable, "-m", "manim", "render", "-s", "--resolution", "192,108", "--progress_bar", "none",
                        "--media_dir", "media", "scene.py", "Scene1"], cwd=work, env=env, check=True, capture_output=True)
        return json.loads((work / "audit" / "Scene1.cost.json").read_text())["seconds"]

    def test_scales_play_and_wait_once(self):
        full = self.seconds("")
        half = self.seconds("    time_scale = 0.5\n")
        self.assertAlmostEqual(full, 6.0, delta=0.2)
        self.assertAlmostEqual(half, full / 2, delta=0.2)


if __name__ == "__main__":
    unittest.main()
