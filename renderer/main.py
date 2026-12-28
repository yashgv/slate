"""Manim render service.

POST   /render      -> {"id": ...}        queue a job, returns immediately (429 when the queue is full)
GET    /jobs/{id}   -> job status         poll until status is done|error|cancelled
DELETE /jobs/{id}   -> cancel a job       kills its Manim processes
GET    /files/...   -> job files          the web app copies the video from here
GET    /health      -> liveness

A check job runs every scene with animations skipped (seconds per scene): it
catches crashes, and from motionkit's measurements predicts each scene's render
time, failing scenes too heavy to render in time. A render job renders each
Scene class separately next to motionkit.py (the shared animation toolkit) and
a manim.cfg that sets the true frame size for the aspect ratio, caches each
clip by its code, concatenates the clips with ffmpeg and grabs a key frame per
scene. The web app copies the results; this service is private to it.

For the web app's review pass, each scene also yields motionkit's layout audit
(clipped text, overlaps, caption collisions) and a four-frame contact sheet,
both cached with the clip and returned on the finished job.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any, Literal

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from sandbox import inspect_script
from tracebacks import compact_traceback

# --------------------------------------------------------------------------
# Configuration
# --------------------------------------------------------------------------

API_KEY = os.environ.get("RENDERER_TOKEN", "")
OUTPUT_DIR = Path(os.environ.get("OUTPUT_DIR", "/tmp/slate-outputs"))
SCENE_CACHE_DIR = Path(os.environ.get("SCENE_CACHE_DIR", "/tmp/slate-scene-cache"))
SCENE_TIMEOUT = max(90, int(os.environ.get("RENDER_TIMEOUT", "90")))       # seconds per scene (fast fail on loops)
JOB_TIMEOUT = int(os.environ.get("JOB_TIMEOUT", "900"))            # seconds per job
JOB_TTL = int(os.environ.get("JOB_TTL", "3600"))                   # keep results this long
MAX_SCENES = int(os.environ.get("MAX_SCENES", "12"))
# Jobs waiting or running at once; past this POST /render answers 429.
MAX_QUEUED_JOBS = int(os.environ.get("MAX_QUEUED_JOBS", "4"))
# Per-scene limits on the Manim process (virtual memory, largest file it may
# write). 0 turns a limit off. Applied with prlimit when it is installed.
SCENE_MEMORY_MB = int(os.environ.get("SCENE_MEMORY_MB", "3072"))
SCENE_FILE_MB = int(os.environ.get("SCENE_FILE_MB", "512"))
SCENE_CACHE_MAX_MB = int(os.environ.get("SCENE_CACHE_MAX_MB", "1024"))
PRLIMIT = shutil.which("prlimit")
# Concurrency: 2 simultaneous renders prevents CPU cache thrashing on software rasterization.
CONCURRENCY = int(os.environ.get("RENDER_CONCURRENCY", str(min(2, max(1, (os.cpu_count() or 1) // 2)))))
# One gate for the whole service, not per job: on a small instance (1-2 GB of
# RAM) two jobs each running CONCURRENCY Manim processes would run out of memory.
RENDER_GATE = asyncio.Semaphore(CONCURRENCY)

# LaTeX and Pango output, shared by every job: Manim names each file by a hash
# of its source, so an equation compiled once is never compiled again. Without
# this every check and every render recompiled every formula (measured: a warm
# cache cuts a scene's check from 17.5s to 7.6s).
TEX_DIR = Path(os.path.realpath(SCENE_CACHE_DIR / "tex"))
TEXT_DIR = Path(os.path.realpath(SCENE_CACHE_DIR / "text"))
# Both caches can be switched off (0) to measure what they save.
SHARED_TEX_CACHE = os.environ.get("SHARED_TEX_CACHE", "1") != "0"
CHECK_CACHE = os.environ.get("CHECK_CACHE", "1") != "0"
# LaTeX reads its input path as TeX: a space, "~" (a Windows short name such
# as YASHVA~1) or "%" in it breaks every formula. Per-job dirs are relative,
# so they never hit this; a shared dir must be absolute, so share only if safe.
if SHARED_TEX_CACHE and not re.fullmatch(r"[A-Za-z0-9_./:\\-]+", TEX_DIR.as_posix()):
    print(f"[renderer] shared TeX cache off: {TEX_DIR} is not a TeX-safe path "
          "(no spaces, ~ or %); point SCENE_CACHE_DIR somewhere plainer to enable it.", flush=True)
    SHARED_TEX_CACHE = False

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
SCENE_CACHE_DIR.mkdir(parents=True, exist_ok=True)
TEX_DIR.mkdir(parents=True, exist_ok=True)
TEXT_DIR.mkdir(parents=True, exist_ok=True)

HERE = Path(__file__).resolve().parent
# What a scene is drawn with: the toolkits, the SVG art and the fonts.
TOOLKITS = [HERE / "motionkit.py", HERE / "picturekit.py", HERE / "atlas.py", HERE / "diagrams.py"]
KIT_FILES = [*TOOLKITS, *sorted((HERE / "art").glob("*.svg")), *sorted((HERE / "fonts").glob("*.ttf"))]
# Bump when the script contract changes (toolkit API, sandbox rules, job fields).
# 2 = Slate maths toolkit, layout audit and contact sheets. 3 = check mode.
# 4 = per-scene segments, DELETE /jobs/{id}, bounded queue, authed /files.
# 5 = render-time prediction in check mode, readable tracebacks, frames list, check "only".
# 6 = shared TeX cache, cached check results, per-scene stats, scene time_scale.
# 7 = picturekit: SVG art, brand fonts and trusted picture scenes.
# 8 = atlas and diagrams: pictures for every subject.
API_VERSION = 8


def _kit_hash() -> str | None:
    if not all(f.is_file() for f in TOOLKITS):
        return None
    h = hashlib.sha256()
    for f in KIT_FILES:
        h.update(f.name.encode() + b"\0" + f.read_bytes())
    return h.hexdigest()[:12]


TOOLKIT_HASH = _kit_hash()

RESOLUTIONS: dict[tuple[str, str], tuple[int, int, int]] = {
    # (aspect, quality) -> (width, height, fps)
    # Preview renders at 24fps. HD renders at 30fps for 2x faster software rasterization.
    ("16:9", "preview"): (960, 540, 24),
    ("16:9", "hd"): (1920, 1080, 30),
    ("9:16", "preview"): (540, 960, 24),
    ("9:16", "hd"): (1080, 1920, 30),
    ("1:1", "preview"): (640, 640, 24),
    ("1:1", "hd"): (1080, 1080, 30),
}

# Manim keeps a 14.2 x 8 frame whatever the pixel size, so a 9:16 render would
# otherwise get a camera frame 25 units tall with the content in a thin band.
FRAME_SIZE: dict[str, tuple[float, float]] = {
    "16:9": (14.222222, 8.0),
    "9:16": (8.0, 14.222222),
    "1:1": (10.0, 10.0),
}

# No CORS: browsers never talk to the renderer, only the web app does.
app = FastAPI(title="Slate renderer", version="1.0.0")

JOBS: dict[str, dict[str, Any]] = {}
# Live Manim/ffmpeg processes and the asyncio task per job, so DELETE can stop them.
JOB_PROCS: dict[str, set[subprocess.Popen]] = {}
JOB_TASKS: dict[str, asyncio.Task] = {}


# --------------------------------------------------------------------------
# Models
# --------------------------------------------------------------------------

class RenderOptions(BaseModel):
    aspect: Literal["16:9", "9:16", "1:1"] = "16:9"
    quality: Literal["preview", "hd"] = "preview"


class RenderRequest(BaseModel):
    code: str = Field(min_length=20)
    options: RenderOptions = RenderOptions()
    # Last-chance mode: skip scenes that crash instead of failing the whole job,
    # so the viewer always gets a video when at least one scene works.
    lenient: bool = False
    # Check mode: run every scene's code to the end with animations
    # fast-forwarded (manim -s at thumbnail size). Catches every crash in
    # seconds instead of minutes, so scenes are repaired before the real render.
    check: bool = False
    # Check mode only: check just these scenes (the ones a repair changed).
    only: list[str] | None = None


def require_key(x_api_key: str = Header(default="")) -> None:
    """Shared-secret auth. Skipped entirely when RENDERER_TOKEN is unset (local dev)."""
    if API_KEY and x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="bad or missing x-api-key")


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------

def _limited(cmd: list[str]) -> list[str]:
    """Wrap a generated-code process in memory and file-size limits."""
    if not PRLIMIT or os.name == "nt":
        return cmd
    limits = []
    if SCENE_MEMORY_MB > 0:
        limits.append(f"--as={SCENE_MEMORY_MB * 1024 * 1024}")
    if SCENE_FILE_MB > 0:
        limits.append(f"--fsize={SCENE_FILE_MB * 1024 * 1024}")
    return [PRLIMIT, *limits, "--", *cmd] if limits else cmd


def _kill_group(proc: subprocess.Popen) -> None:
    """Kill the process and everything it started (latex, dvisvgm, ffmpeg)."""
    try:
        if os.name != "nt":
            os.killpg(proc.pid, signal.SIGKILL)
        else:
            proc.kill()
    except (ProcessLookupError, PermissionError, OSError):
        pass


def _run(cmd: list[str], cwd: Path, timeout: int,
         extra_env: dict[str, str] | None = None,
         job_id: str | None = None) -> subprocess.CompletedProcess[str]:
    """Run a child process with no inherited env surprises and a hard timeout."""
    env = {
        **(extra_env or {}),
        "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
        "HOME": os.environ.get("HOME", "/home/manimuser"),
        "TMPDIR": "/tmp",
        # Manim reads these; pin them so a job cannot pick up a stale global config.
        "MPLBACKEND": "Agg",
        "PYTHONDONTWRITEBYTECODE": "1",
        # On SIGABRT, dump every thread's Python stack to stderr (see below).
        "PYTHONFAULTHANDLER": "1",
        # Manim prints LaTeX errors verbatim; on a non-UTF-8 console (Windows)
        # printing a formula containing "≤" crashes the render.
        "PYTHONIOENCODING": "utf-8",
        # One BLAS/OpenMP thread: less memory, and no thread pools fighting for
        # the one or two vCPUs of a small instance.
        "OPENBLAS_NUM_THREADS": "1",
        "OMP_NUM_THREADS": "1",
    }
    if os.name == "nt":
        # Running the service directly on Windows (no Docker): Python cannot
        # resolve the home directory, and so cannot even import manim, without
        # these. They are system paths, never secrets.
        for key in ("SYSTEMROOT", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP"):
            if key in os.environ:
                env[key] = os.environ[key]
        env["TMPDIR"] = os.environ.get("TEMP", env["TMPDIR"])
    # Its own session: on timeout or cancel the whole process group goes.
    proc = subprocess.Popen(cmd, cwd=str(cwd), env=env, text=True, encoding="utf-8", errors="replace",
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            start_new_session=(os.name != "nt"))
    procs = JOB_PROCS.setdefault(job_id, set()) if job_id else None
    if procs is not None:
        procs.add(proc)
    try:
        out, err = proc.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        # Abort instead of killing: with PYTHONFAULTHANDLER set, the child dumps
        # its live stack, naming the scene.py line it was stuck on, which is
        # what a repair model needs to fix a slow scene. (SIGINT is swallowed
        # by manim's CLI as a bare "Aborted!".) Kill only if that stalls.
        proc.send_signal(getattr(signal, "SIGABRT", signal.SIGTERM))
        try:
            out, err = proc.communicate(timeout=10)
        except subprocess.TimeoutExpired:
            _kill_group(proc)
            out, err = proc.communicate()
        _kill_group(proc)
        raise subprocess.TimeoutExpired(cmd, timeout, output=out, stderr=err)
    finally:
        if procs is not None:
            procs.discard(proc)
    _kill_group(proc)  # stray grandchildren of a finished scene
    return subprocess.CompletedProcess(cmd, proc.returncode, out, err)


def _stuck_at(faulthandler_dump: str, code: str) -> str:
    """The generated script's frames from a faulthandler dump, innermost first,
    with their source lines: exactly where a too-slow scene spent its time."""
    import re

    lines = code.splitlines()
    out = []
    for m in re.finditer(r'File "([^"]+)", line (\d+) in (\S+)', faulthandler_dump):
        path, num, func = m.group(1), int(m.group(2)), m.group(3)
        if "site-packages" in path or not path.endswith("scene.py"):
            continue
        src = lines[num - 1].strip() if 0 < num <= len(lines) else ""
        out.append(f"line {num} in {func}: {src}")
    if not out:
        return ""
    return " It was busy here (innermost call first):\n" + "\n".join(out[:6])


def _error_tail(text: str, limit: int = 4000) -> str:
    """The useful end of a manim failure: from the traceback on, without the
    progress-bar noise that would bury it for the reader and the repair model."""
    lines = [ln for ln in text.splitlines() if "it/s]" not in ln and "s/it]" not in ln and ln.strip()]
    text = "\n".join(lines)
    start = text.rfind("Traceback")
    if start != -1:
        text = text[text.rfind("\n", 0, start) + 1:]
    return text[-limit:]


def _concat(clips: list[Path], out: Path, work: Path) -> tuple[bool, str]:
    """Join clips. Stream-copy first; re-encode only if the copy path fails."""
    if len(clips) == 1:
        shutil.copy(clips[0], out)
        return True, ""

    listing = work / "concat.txt"
    listing.write_text("".join(f"file '{c.as_posix()}'\n" for c in clips), encoding="utf-8")

    copy = _run(
        ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", str(out)],
        work,
        120,
    )
    if copy.returncode == 0 and out.exists() and out.stat().st_size > 0:
        return True, copy.stderr[-2000:]

    # Different scenes can end up with mismatched stream params; re-encode.
    reencode = _run(
        [
            "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(listing),
            "-c:v", "libx264", "-preset", "medium", "-crf", "20",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out),
        ],
        work,
        300,
    )
    return reencode.returncode == 0, (copy.stderr + "\n" + reencode.stderr)[-3000:]


def _key_frame(clip: Path, png: Path, work: Path) -> bool:
    """One representative frame: 70% through the scene, when its picture is
    built up. (The very end is the auto fade-out: a dark frame.)"""
    duration = _duration(clip, work)
    ok = _run(
        ["ffmpeg", "-y", "-ss", f"{duration * 0.7:.3f}", "-i", str(clip),
         "-frames:v", "1", "-q:v", "2", str(png)],
        work,
        60,
    )
    if duration > 0.3 and ok.returncode == 0 and png.exists():
        return True
    # Very short clip: -sseof can land past the end, so just take frame 0.
    retry = _run(
        ["ffmpeg", "-y", "-i", str(clip), "-frames:v", "1", "-q:v", "2", str(png)],
        work,
        60,
    )
    return retry.returncode == 0 and png.exists()


# Contact-sheet layout per aspect: (columns, rows, tile width in px). Four
# moments of a scene in one image is what the vision reviewer judges.
SHEET_GRID: dict[str, tuple[int, int, int]] = {
    "16:9": (2, 2, 640),
    "9:16": (4, 1, 300),
    "1:1": (2, 2, 480),
}


def _duration(clip: Path, work: Path) -> float:
    probe = _run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                  "-of", "default=nw=1:nk=1", str(clip)], work, 30)
    try:
        return float(probe.stdout.strip())
    except ValueError:
        return 0.0


def _contact_sheet(clip: Path, out: Path, work: Path, aspect: str) -> bool:
    """Tile four frames, from 15% to ~80% of the clip, into one JPEG. The very
    start (fade-in) and end (auto fade-out) are skipped: nothing to judge there."""
    cols, rows, tile_w = SHEET_GRID[aspect]
    count = cols * rows
    duration = _duration(clip, work)
    if duration <= 0.2:
        return False
    start = duration * 0.15
    step = (duration * 0.85) / count
    proc = _run(
        ["ffmpeg", "-y", "-ss", f"{start:.3f}", "-i", str(clip),
         "-vf", f"fps=1/{step:.4f},scale={tile_w}:-2,tile={cols}x{rows}:padding=4:color=black",
         "-frames:v", "1", "-q:v", "3", str(out)],
        work,
        60,
    )
    return proc.returncode == 0 and out.exists() and out.stat().st_size > 0


def _read_audit(path: Path) -> list[dict[str, Any]]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except (OSError, ValueError):
        return []


# ---- render-time prediction ----------------------------------------------
# Check mode skips animations, so on its own it cannot see a scene that runs
# fine but takes ten minutes to render. motionkit measures, per scene, the
# seconds of animation and the per-frame drawing work (updaters + moving
# objects, timed on this machine); this model turns that into render seconds:
#     start-up + per-frame cost (pixels, encoding) * frames + C * fps * work
# Fitted on 2D and 3D scenes at both qualities; predictions run 10-30% high
# (so the threshold below has headroom). The work term is measured on the
# machine that will render, so a slower or busier box predicts slower.
COST_MODEL = {"preview": (5.0, 0.041, 0.95), "hd": (5.0, 0.085, 1.5)}
# A scene predicted to need more than this share of RENDER_TIMEOUT fails the check.
HEAVY_AT = float(os.environ.get("HEAVY_AT", "0.8"))
OUTRO_SECONDS = 1.4  # the toolkit's automatic fade-out, played after measuring


def _read_cost(path: Path) -> dict[str, Any] | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def _predict(cost: dict[str, Any], quality: str, fps: int) -> tuple[float, float]:
    """Predicted render seconds, and render seconds per second of animation."""
    start, per_frame, work_k = COST_MODEL.get(quality, COST_MODEL["preview"])
    seconds = float(cost.get("seconds") or 0.0) + OUTRO_SECONDS
    work = float(cost.get("work") or 0.0)
    total = start + per_frame * fps * seconds + work_k * fps * work
    return total, (total - start) / max(seconds, 0.1)


def _too_heavy(scene: str, cost: dict[str, Any], predicted: float, per_second: float, quality: str) -> str:
    start = COST_MODEL.get(quality, COST_MODEL["preview"])[0]
    fits = max(4, int((HEAVY_AT * 0.85 * SCENE_TIMEOUT - start) / max(per_second, 0.01)))
    three_d = bool(cost.get("three_d"))
    lighten = ("drop Dot3D/point3d spheres, Arrow3D and extra surfaces, keep surface resolution at 16 or less, "
               "and avoid always_redraw; or make it a 2D StudioScene if depth is not essential"
               if three_d else
               "avoid always_redraw and per-frame updaters on complex objects, and keep fewer objects moving at once")
    return (f"{scene} failed:\nTOO HEAVY TO RENDER IN TIME: {cost.get('seconds', 0):.0f}s of "
            f"{'3D ' if three_d else ''}animation is predicted to take ~{predicted:.0f}s to render on this server "
            f"(limit {SCENE_TIMEOUT}s; each second of animation costs ~{per_second:.1f}s). "
            f"Cut the scene to at most {fits}s of animation in total (shorter run_time and self.wait, "
            f"fewer self.play calls) and lighten it: {lighten}.")


def _prune_jobs() -> None:
    cutoff = time.time() - JOB_TTL
    for jid in [j for j, v in JOBS.items()
                if v.get("created", 0) < cutoff and v.get("status") not in ("queued", "rendering")]:
        JOBS.pop(jid, None)
        shutil.rmtree(OUTPUT_DIR / jid, ignore_errors=True)
    # Output folders left behind by a restart (no longer in JOBS).
    for folder in OUTPUT_DIR.iterdir():
        try:
            if folder.is_dir() and folder.name not in JOBS and folder.stat().st_mtime < cutoff:
                shutil.rmtree(folder, ignore_errors=True)
        except OSError:
            continue


def _prune_cache() -> None:
    """Keep the scene cache (clips, check results, TeX) under SCENE_CACHE_MAX_MB,
    least recently used first."""
    if SCENE_CACHE_MAX_MB <= 0:
        return
    try:
        files = [(f, f.stat()) for d in (SCENE_CACHE_DIR, TEX_DIR, TEXT_DIR)
                 for f in d.iterdir() if f.is_file()]
    except OSError:
        return
    total = sum(st.st_size for _, st in files)
    limit = SCENE_CACHE_MAX_MB * 1024 * 1024
    for f, st in sorted(files, key=lambda x: x[1].st_mtime):
        if total <= limit:
            break
        try:
            f.unlink()
            total -= st.st_size
        except OSError:
            continue


async def _janitor() -> None:
    """Every ten minutes: expire old jobs and their files, trim the cache."""
    while True:
        await asyncio.sleep(600)
        try:
            _prune_jobs()
            _prune_cache()
        except Exception:  # noqa: BLE001 -- housekeeping must never take the service down
            pass


# --------------------------------------------------------------------------
# The render job
# --------------------------------------------------------------------------

def _set(job_id: str, **fields: Any) -> None:
    JOBS.setdefault(job_id, {}).update(fields)


def _stop_procs(job_id: str) -> None:
    for proc in list(JOB_PROCS.get(job_id, ())):
        _kill_group(proc)


async def run_job(job_id: str, req: RenderRequest) -> None:
    # A background task that raises dies silently and leaves the job "rendering"
    # forever, so surface any unexpected failure as a normal job error.
    task = asyncio.current_task()
    if task:
        JOB_TASKS[job_id] = task
    try:
        await asyncio.wait_for(_run_job(job_id, req), JOB_TIMEOUT)
    except asyncio.TimeoutError:
        _stop_procs(job_id)
        _set(job_id, status="error", progress=100,
             error=f"Job exceeded the overall time budget ({JOB_TIMEOUT}s).")
    except asyncio.CancelledError:
        _stop_procs(job_id)
        _set(job_id, status="cancelled", progress=100, message="Cancelled", error="Cancelled.")
    except Exception as e:  # noqa: BLE001
        _stop_procs(job_id)
        _set(job_id, status="error", progress=100,
             error=f"Renderer crashed: {type(e).__name__}: {e}")
    finally:
        JOB_TASKS.pop(job_id, None)
        JOB_PROCS.pop(job_id, None)


SCENE_CLASS_RE = re.compile(
    r"^class\s+(\w+)\s*\(\s*(?:StudioScene|Studio3DScene|Scene|MovingCameraScene|ThreeDScene)\s*\)",
    re.MULTILINE,
)


def _split_scene_blocks(code: str) -> tuple[str, dict[str, str]]:
    matches = list(SCENE_CLASS_RE.finditer(code))
    if not matches:
        return code, {}
    header = code[: matches[0].start()]
    blocks: dict[str, str] = {}
    for i, m in enumerate(matches):
        name = m.group(1)
        end = matches[i + 1].start() if i + 1 < len(matches) else len(code)
        blocks[name] = code[m.start():end]
    return header, blocks


# Bump when what is cached per scene changes (2 = key frame taken mid-scene).
CACHE_VERSION = 2
# Bump when what a cached check result means changes.
CHECK_CACHE_VERSION = 1


def _scene_cache_key(header: str, scene_code: str, resolution: tuple[int, int, int]) -> str:
    # The toolkit hash is part of the key: after a motionkit upgrade, a cached
    # clip would otherwise replay the old toolkit's rendering of the same code.
    # (The resolution also fixes the aspect, and with it the frame size.)
    content = (f"{CACHE_VERSION}\n{TOOLKIT_HASH}\n{header.strip()}\n{scene_code.strip()}\n"
               f"{resolution[0]}x{resolution[1]}@{resolution[2]}")
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


def _check_cache_key(header: str, scene_code: str, aspect: str, fps: int) -> str:
    """A check runs the scene at thumbnail size, so its result depends on the
    code, the toolkit and the frame, plus the fps its cost was measured for."""
    content = (f"check{CHECK_CACHE_VERSION}\n{TOOLKIT_HASH}\n{header.strip()}\n{scene_code.strip()}\n"
               f"{FRAME_SIZE[aspect]}@{fps}")
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


def _atomic_copy(src: Path, dest: Path) -> None:
    """Copy so that a reader never sees half a file: two jobs filling the same
    cache entry, or a crash mid-copy, leave either the old file or the new one."""
    tmp = dest.with_name(f"{dest.name}.{uuid.uuid4().hex[:8]}.tmp")
    try:
        shutil.copy(src, tmp)
        os.replace(tmp, dest)
    finally:
        tmp.unlink(missing_ok=True)


def _atomic_write(dest: Path, text: str) -> None:
    tmp = dest.with_name(f"{dest.name}.{uuid.uuid4().hex[:8]}.tmp")
    try:
        tmp.write_text(text, encoding="utf-8")
        os.replace(tmp, dest)
    finally:
        tmp.unlink(missing_ok=True)


# One lock per cache key: two jobs that need the same scene (an identical
# lesson submitted twice) render it once; the second reads the cache.
_KEY_LOCKS: dict[str, tuple[asyncio.Lock, int]] = {}


class _key_lock:
    def __init__(self, key: str) -> None:
        self.key = key

    async def __aenter__(self) -> None:
        lock, users = _KEY_LOCKS.get(self.key, (asyncio.Lock(), 0))
        _KEY_LOCKS[self.key] = (lock, users + 1)
        await lock.acquire()

    async def __aexit__(self, *exc: Any) -> None:
        lock, users = _KEY_LOCKS[self.key]
        lock.release()
        if users <= 1:
            _KEY_LOCKS.pop(self.key, None)
        else:
            _KEY_LOCKS[self.key] = (lock, users - 1)


async def _run_job(job_id: str, req: RenderRequest) -> None:
    started = time.time()
    _set(job_id, status="rendering", progress=5, message="Checking the script…")

    guard = inspect_script(req.code)
    if not guard.ok:
        _set(
            job_id,
            status="error",
            progress=100,
            error="Script rejected by the sandbox:\n- " + "\n- ".join(guard.problems),
        )
        return

    scenes = guard.scenes[:MAX_SCENES]
    if req.check and req.only:
        scenes = [sc for sc in scenes if sc in req.only] or scenes
    width, height, fps = RESOLUTIONS[(req.options.aspect, req.options.quality)]

    out_dir = OUTPUT_DIR / job_id
    out_dir.mkdir(parents=True, exist_ok=True)

    header, scene_blocks = _split_scene_blocks(req.code)

    logs: list[str] = []
    clips: list[Path] = []
    segments: list[dict[str, Any]] = []
    frames: list[tuple[str, Path]] = []
    # Per-scene layout audit (from motionkit) and contact sheet, for the reviewer.
    audits: dict[str, list[dict[str, Any]]] = {}
    sheets: dict[str, Path] = {}

    with tempfile.TemporaryDirectory(prefix="slate-") as tmp:
        work = Path(tmp)
        script = work / "scene.py"
        script.write_text(req.code, encoding="utf-8")
        for kit in TOOLKITS:
            shutil.copy(kit, work / kit.name)
        frame_w, frame_h = FRAME_SIZE[req.options.aspect]
        shared = (f"tex_dir = {TEX_DIR.as_posix()}\ntext_dir = {TEXT_DIR.as_posix()}\n"
                  if SHARED_TEX_CACHE else "")
        (work / "manim.cfg").write_text(
            f"[CLI]\nframe_width = {frame_w}\nframe_height = {frame_h}\n{shared}",
            encoding="utf-8",
        )
        # Per scene: seconds spent, and whether the result came from the cache.
        stats: dict[str, dict[str, Any]] = {}
        size = ["--resolution", f"{width},{height}", "--frame_rate", str(fps)]
        gate = RENDER_GATE
        audit_dir = work / "audit"
        audit_env = {"SLATE_AUDIT_DIR": str(audit_dir), "SLATE_KIT_DIR": str(HERE)}

        async def manim(scene: str, extra: list[str], timeout: int, check: bool = False) -> str | None:
            """Run one scene; return None on success or a readable failure."""
            # Manim's own cache hashes every object before every animation (about 15% of a render)
            # to reuse clips from an earlier run in the same folder; this folder is always new.
            cmd = ["manim", "render", "--disable_caching", "--media_dir", f"media/{scene}", *extra,
                   "--progress_bar", "none", "--verbosity", "WARNING", str(script), scene]
            env = {**audit_env, "SLATE_CHECK": "1"} if check else audit_env
            async with gate:
                try:
                    proc = await asyncio.to_thread(_run, _limited(cmd), work, timeout, env, job_id)
                except subprocess.TimeoutExpired as e:
                    return (f"{scene} took longer than {timeout}s (too slow: the cost is spread over the whole "
                            "scene, so shorten and lighten all of it, not just the line where time ran out)."
                            + _stuck_at(e.stderr or "", req.code))
            logs.append(f"$ {' '.join(cmd)}\n{proc.stdout}\n{proc.stderr}")
            if proc.returncode == 0:
                return None
            # The script's own failing line and the exception, not 10 KB of library frames.
            readable = compact_traceback(proc.stderr or "", req.code)
            return f"{scene} failed:\n" + (readable or _error_tail(proc.stderr or proc.stdout, 2500))

        if req.check:
            _set(job_id, progress=10, message=f"Checking {len(scenes)} scenes…")
            measured_by: dict[str, dict[str, Any] | None] = {}

            async def check(sc: str) -> str | None:
                block = scene_blocks.get(sc, "")
                key = _check_cache_key(header, block, req.options.aspect, fps)
                cached = SCENE_CACHE_DIR / f"{key}.check.json"
                rendered = SCENE_CACHE_DIR / f"{_scene_cache_key(header, block, (width, height, fps))}.mp4"
                t0 = time.time()
                async with _key_lock(key):
                    hit = _read_cost(cached) if CHECK_CACHE else None
                    if hit is not None:
                        # This exact code already ran cleanly: its measured cost is still true.
                        os.utime(cached)
                        measured_by[sc] = hit.get("cost")
                        stats[sc] = {"seconds": 0.0, "cached": True}
                        return None
                    if CHECK_CACHE and rendered.exists() and rendered.stat().st_size > 1000:
                        # It already rendered at this quality: nothing left to predict.
                        measured_by[sc] = None
                        stats[sc] = {"seconds": 0.0, "cached": True}
                        return None
                    err = await manim(sc, ["-s", "--resolution", "192,108"], min(SCENE_TIMEOUT, 180), check=True)
                    stats[sc] = {"seconds": round(time.time() - t0, 2), "cached": False}
                    measured_by[sc] = _read_cost(audit_dir / f"{sc}.cost.json")
                    if err is None:
                        # Only clean runs are remembered: a failure is what a repair changes.
                        _atomic_write(cached, json.dumps({"cost": measured_by[sc]}))
                    return err

            results = await asyncio.gather(*[check(sc) for sc in scenes])
            broken = {sc: err for sc, err in zip(scenes, results) if err}
            # A scene that runs but would not finish rendering in time fails
            # here, in seconds, instead of at the end of a long render.
            costs: dict[str, dict[str, Any]] = {}
            for sc in scenes:
                if sc in broken:
                    continue
                measured = measured_by.get(sc)
                if not measured:
                    continue
                predicted, per_second = _predict(measured, req.options.quality, fps)
                costs[sc] = {"seconds": measured.get("seconds"), "predicted": round(predicted)}
                if predicted > HEAVY_AT * SCENE_TIMEOUT:
                    broken[sc] = _too_heavy(sc, measured, predicted, per_second, req.options.quality)
            passed = [sc for sc in scenes if sc not in broken]
            if broken:
                _set(job_id, status="error", progress=100, failed=list(broken), passed=passed, costs=costs,
                     stats=stats,
                     error=f"{len(broken)} of {len(scenes)} scenes failed to render"
                           + (f" ({', '.join(passed)} passed)" if passed else "") + ":\n\n"
                           + "\n\n".join(broken.values())[-9000:])
            else:
                _set(job_id, status="done", progress=100, failed=[], passed=passed, costs=costs, stats=stats,
                     message=f"All {len(scenes)} scenes run cleanly ({time.time() - started:.0f}s)")
            return

        # Render each scene directly to MP4 in parallel with persistent caching.
        # Scenes already rendered in previous attempts resolve in 0.00s from cache.
        _set(job_id, progress=10, message=f"Rendering {len(scenes)} scenes…")
        done_count = 0

        async def render(scene: str) -> str | None:
            cache_key = _scene_cache_key(header, scene_blocks.get(scene, ""), (width, height, fps))
            async with _key_lock(cache_key):
                return await render_locked(scene, cache_key)

        async def render_locked(scene: str, cache_key: str) -> str | None:
            nonlocal done_count
            cached_clip = SCENE_CACHE_DIR / f"{cache_key}.mp4"
            cached_png = SCENE_CACHE_DIR / f"{cache_key}.png"
            cached_sheet = SCENE_CACHE_DIR / f"{cache_key}.sheet.jpg"
            cached_audit = SCENE_CACHE_DIR / f"{cache_key}.audit.json"
            sheet = out_dir / f"{scene}_sheet.jpg"
            t0 = time.time()

            # Check persistent cache: instant hit avoids re-rendering passed scenes!
            if cached_clip.exists() and cached_clip.stat().st_size > 1000:
                # Touch on use: the cache is pruned least-recently-used first.
                for f in (cached_clip, cached_png, cached_sheet, cached_audit):
                    try:
                        os.utime(f)
                    except OSError:
                        pass
                dest_dir = work / "media" / scene
                dest_dir.mkdir(parents=True, exist_ok=True)
                shutil.copy(cached_clip, dest_dir / f"{scene}.mp4")
                if cached_png.exists():
                    shutil.copy(cached_png, out_dir / f"{scene}.png")
                if cached_sheet.exists():
                    shutil.copy(cached_sheet, sheet)
                    sheets[scene] = sheet
                audits[scene] = _read_audit(cached_audit)
                logs.append(f"[CACHE HIT] {scene} loaded from persistent scene cache in 0.00s.")
                stats[scene] = {"seconds": round(time.time() - t0, 2), "cached": True}
                done_count += 1
                _set(job_id, progress=int(10 + 74 * done_count / len(scenes)),
                     message=f"Rendered {done_count}/{len(scenes)} scenes (cache)…")
                return None

            err = await manim(scene, [*size, "--format", "mp4",
                                      "--output_file", scene], SCENE_TIMEOUT)
            done_count += 1
            _set(job_id, progress=int(10 + 74 * done_count / len(scenes)),
                 message=f"Rendered {done_count}/{len(scenes)} scenes…")

            if err is None:
                produced = sorted((work / "media" / scene).rglob(f"{scene}.mp4"), key=lambda q: q.stat().st_mtime)
                if produced and produced[-1].stat().st_size > 1000:
                    # Side files first, the clip last: the clip's presence is what
                    # marks the entry complete for the next job.
                    png = out_dir / f"{scene}.png"
                    if _key_frame(produced[-1], png, work):
                        _atomic_copy(png, cached_png)
                    if await asyncio.to_thread(_contact_sheet, produced[-1], sheet, work,
                                               req.options.aspect):
                        _atomic_copy(sheet, cached_sheet)
                        sheets[scene] = sheet
                    report = audit_dir / f"{scene}.json"
                    audits[scene] = _read_audit(report)
                    if report.exists():
                        _atomic_copy(report, cached_audit)
                    _atomic_copy(produced[-1], cached_clip)
                else:
                    err = f"{scene} failed:\nMISSING OUTPUT: manim exited cleanly but wrote no usable video file."
            stats[scene] = {"seconds": round(time.time() - t0, 2), "cached": False}

            return err

        results = await asyncio.gather(*[render(sc) for sc in scenes])
        broken = {sc: err for sc, err in zip(scenes, results) if err}
        skipped: list[dict[str, str]] = [{"scene": sc, "error": err[-1500:]} for sc, err in broken.items()]

        if broken and (not req.lenient or len(broken) == len(scenes)):
            ok_list = [sc for sc in scenes if sc not in broken]
            _set(job_id, status="error", progress=100,
                 error=f"{len(broken)} of {len(scenes)} scenes failed to render"
                       + (f" ({', '.join(ok_list)} passed)" if ok_list else "") + ":\n\n"
                       + "\n\n".join(broken.values())[-7000:],
                 logs="\n".join(logs)[-8000:])
            return

        for i, scene in enumerate(scenes):
            if scene in broken:
                continue
            produced = sorted((work / "media" / scene).rglob(f"{scene}.mp4"), key=lambda q: q.stat().st_mtime)
            if not produced:
                err = f"{scene} produced no video file."
                if req.lenient:
                    skipped.append({"scene": scene, "error": err[-1500:]})
                    continue
                _set(job_id, status="error", progress=100, error=err, logs="\n".join(logs)[-8000:])
                return

            clip = work / f"clip_{i:02d}.mp4"
            shutil.copy(produced[-1], clip)
            clips.append(clip)
            # Where each scene sits in the final video: the player's timeline.
            length = _duration(clip, work)
            start = segments[-1]["start"] + segments[-1]["duration"] if segments else 0.0
            segments.append({"scene": scene, "start": round(start, 3), "duration": round(length, 3)})
            png = out_dir / f"{scene}.png"
            if not png.exists():
                _key_frame(clip, png, work)
            if png.exists():
                frames.append((scene, png))

        if not clips:
            _set(job_id, status="error", progress=100,
                 error="Every scene failed:\n\n" + "\n\n".join(x["error"] for x in skipped)[-6000:],
                 logs="\n".join(logs)[-8000:])
            return

        _set(job_id, progress=84, message="Joining the scenes…")
        final = out_dir / "video.mp4"
        ok, ff_log = _concat(clips, final, work)
        logs.append(ff_log)
        if not ok:
            _set(job_id, status="error", progress=100,
                 error="ffmpeg could not join the scenes:\n" + ff_log[-3000:],
                 logs="\n".join(logs)[-8000:])
            return

    # The web app copies video.mp4 and the key frames from /files/{id}/{file}.
    _set(
        job_id,
        status="done",
        progress=100,
        segments=segments,
        message=f"Rendered {len(clips)} scenes in {time.time() - started:.0f}s"
                + (f" (skipped {len(skipped)} that failed)" if skipped else ""),
        skipped=skipped,
        audit={sc: audits.get(sc, []) for sc in scenes if sc not in broken},
        sheets=[{"scene": sc, "file": sheets[sc].name} for sc in scenes
                if sc in sheets and sc not in broken],
        frames=[{"scene": sc, "file": png.name} for sc, png in frames],
        stats=stats,
        logs="\n".join(logs)[-8000:],
    )


# --------------------------------------------------------------------------
# Routes
# --------------------------------------------------------------------------

@app.get("/health")
async def health() -> dict[str, Any]:
    manim = shutil.which("manim")
    ffmpeg = shutil.which("ffmpeg")
    latex = shutil.which("latex")
    return {
        "ok": bool(manim and ffmpeg and bool(TOOLKIT_HASH)),
        # The web app refuses a renderer whose API is older than it expects:
        # an outdated image rejects every script, and no repair can fix that.
        "api": API_VERSION,
        "toolkit": TOOLKIT_HASH,
        "manim": manim,
        "ffmpeg": ffmpeg,
        "latex": latex,
        "jobs": len(JOBS),
        "active": sum(1 for j in JOBS.values() if j.get("status") in ("queued", "rendering")),
        "limits": {"concurrency": CONCURRENCY, "queue": MAX_QUEUED_JOBS, "scene_timeout": SCENE_TIMEOUT,
                   "scene_memory_mb": SCENE_MEMORY_MB if PRLIMIT else None},
        "caches": {"tex": SHARED_TEX_CACHE, "check": CHECK_CACHE},
    }


@app.on_event("startup")
async def _start_janitor() -> None:
    _prune_jobs()
    _prune_cache()
    asyncio.create_task(_janitor())


@app.post("/render", dependencies=[Depends(require_key)])
async def render(req: RenderRequest, background: BackgroundTasks) -> dict[str, Any]:
    _prune_jobs()

    # Reject unrunnable scripts synchronously so the caller can repair immediately.
    guard = inspect_script(req.code)
    if not guard.ok:
        raise HTTPException(
            status_code=422,
            detail="Script rejected by the sandbox: " + "; ".join(guard.problems),
        )

    # A small machine queues work instead of running out of memory.
    active = sum(1 for j in JOBS.values() if j.get("status") in ("queued", "rendering"))
    if active >= MAX_QUEUED_JOBS:
        raise HTTPException(status_code=429, detail=f"{active} jobs are already queued; try again shortly.")

    job_id = uuid.uuid4().hex
    JOBS[job_id] = {
        "id": job_id,
        "status": "queued",
        "progress": 0,
        "message": f"Queued {len(guard.scenes)} scenes",
        "created": time.time(),
        "scenes": guard.scenes,
    }
    background.add_task(run_job, job_id, req)
    return {"id": job_id, "status": "queued", "scenes": guard.scenes}


@app.get("/jobs/{job_id}", dependencies=[Depends(require_key)])
async def job_status(job_id: str) -> dict[str, Any]:
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="unknown job")
    return {k: v for k, v in job.items() if k != "created"}


@app.delete("/jobs/{job_id}", dependencies=[Depends(require_key)])
async def cancel_job(job_id: str) -> dict[str, Any]:
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="unknown job")
    if job.get("status") not in ("queued", "rendering"):
        return {"id": job_id, "status": job.get("status")}
    _stop_procs(job_id)
    task = JOB_TASKS.get(job_id)
    if task:
        task.cancel()
    _set(job_id, status="cancelled", progress=100, message="Cancelled", error="Cancelled.")
    return {"id": job_id, "status": "cancelled"}


@app.get("/files/{job_id}/{name}", dependencies=[Depends(require_key)])
async def serve_file(job_id: str, name: str) -> FileResponse:
    """A job's files (video, key frames, contact sheets), for the web app."""
    if "/" in name or ".." in name or "/" in job_id or ".." in job_id:
        raise HTTPException(status_code=400, detail="bad path")
    path = (OUTPUT_DIR / job_id / name).resolve()
    if not path.is_file() or OUTPUT_DIR.resolve() not in path.parents:
        raise HTTPException(status_code=404, detail="not found")
    return FileResponse(path)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
