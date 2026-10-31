"""Renderer benchmark: real Manim, no model calls.

Drives a running renderer (renderer/main.py) through its public API with the
scene files in bench/fixtures and times what a lesson pays for:

  check  cold   every scene run once with animations skipped (new code)
  render cold   every scene rendered and joined (new code)
  check  warm   the same code again (what a resumed or repeated lesson pays)
  render warm   the same code again

"Cold" changes a comment in each file's header, which misses the scene and
check caches but not the shared TeX cache (TeX is keyed by the formula). To
measure without the TeX cache too, start the renderer with SHARED_TEX_CACHE=0
(and CHECK_CACHE=0 for the old behaviour); /health reports which caches are on.

    python bench/render_bench.py --url http://127.0.0.1:8765 --token tok --runs 3
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
import urllib.request
import uuid
from pathlib import Path

FIXTURES = Path(__file__).with_name("fixtures")


def call(url: str, token: str, method: str = "GET", body: dict | None = None) -> dict:
    req = urllib.request.Request(url, method=method, headers={"x-api-key": token, "Content-Type": "application/json"},
                                 data=json.dumps(body).encode() if body is not None else None)
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.loads(res.read())


def run_job(base: str, token: str, code: str, quality: str, check: bool) -> tuple[float, dict]:
    started = time.perf_counter()
    job = call(base + "/render", token, "POST",
               {"code": code, "options": {"aspect": "16:9", "quality": quality}, "check": check, "lenient": True})
    while True:
        time.sleep(0.25)
        state = call(base + "/jobs/" + job["id"], token)
        if state["status"] in ("done", "error", "cancelled"):
            return time.perf_counter() - started, state


def pct(values: list[float], p: float) -> float:
    s = sorted(values)
    return s[min(len(s) - 1, max(0, round(p * (len(s) - 1))))]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8765")
    ap.add_argument("--token", default="tok")
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--quality", default="preview", choices=["preview", "hd"])
    ap.add_argument("--fixture", action="append", help="fixture file name(s); default: all")
    ap.add_argument("--out", help="write the raw results here as JSON")
    args = ap.parse_args()
    # Renderer errors carry box-drawing characters; a cp1252 console cannot print them.
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    health = call(args.url + "/health", args.token)
    print(f"renderer api {health.get('api')} caches {health.get('caches', 'n/a (api < 6)')}")
    files = [FIXTURES / f for f in args.fixture] if args.fixture else sorted(FIXTURES.glob("*.py"))
    results: dict[str, dict[str, list[float]]] = {}
    raw = []

    for path in files:
        source = path.read_text(encoding="utf-8")
        timings = results.setdefault(path.stem, {})
        for run in range(args.runs):
            # A comment after the imports: new cache keys, same picture.
            code = source.replace("import math\n", f"import math\n# bench {uuid.uuid4().hex}\n", 1)
            for phase in ("check cold", "render cold", "check warm", "render warm"):
                seconds, state = run_job(args.url, args.token, code, args.quality, phase.startswith("check"))
                ok = state["status"] == "done"
                timings.setdefault(phase, []).append(seconds)
                raw.append({"fixture": path.stem, "run": run, "phase": phase, "seconds": round(seconds, 2),
                            "status": state["status"], "stats": state.get("stats"),
                            "error": None if ok else (state.get("error") or "")[:400]})
                print(f"{path.stem:24s} run {run}  {phase:12s} {seconds:7.2f}s  {state['status']}"
                      + ("" if ok else "  " + (state.get("error") or "")[:160].replace("\n", " ")))

    print("\nfixture                  phase         median     p95   (n)")
    for name, phases in results.items():
        for phase, values in phases.items():
            print(f"{name:24s} {phase:12s} {statistics.median(values):7.2f}s {pct(values, 0.95):7.2f}s  ({len(values)})")
    if args.out:
        Path(args.out).write_text(json.dumps({"health": health, "results": raw}, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
