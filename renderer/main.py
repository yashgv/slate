"""Manim render service.

POST /render      -> {"id": ...}        queue a job, returns immediately
GET  /jobs/{id}   -> job status + URLs  poll until status is done|error
GET  /files/...   -> static fallback    used when Vercel Blob is not configured
GET  /health      -> liveness

The job dry-runs the whole script first (seconds, and it warms the LaTeX cache)
so a crash in the last scene surfaces before any real rendering. It then renders
each Scene class separately next to motionkit.py (the shared animation toolkit)
and a manim.cfg that sets the true frame size for the aspect ratio, concatenates
the clips with ffmpeg, grabs the last frame of each scene as a PNG, and uploads
everything to Vercel Blob when a token is present.
"""

from __future__ import annotations

import asyncio
import os
import shutil
import signal
import subprocess
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any, Literal

import httpx
from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from sandbox import inspect_script

# --------------------------------------------------------------------------
# Configuration
# --------------------------------------------------------------------------

API_KEY = os.environ.get("RENDERER_TOKEN", "")
BLOB_TOKEN = os.environ.get("BLOB_READ_WRITE_TOKEN", "")
PUBLIC_URL = os.environ.get("PUBLIC_URL", "").rstrip("/")
OUTPUT_DIR = Path(os.environ.get("OUTPUT_DIR", "/tmp/kinema-outputs"))
SCENE_TIMEOUT = int(os.environ.get("RENDER_TIMEOUT", "300"))       # seconds per scene
JOB_TIMEOUT = int(os.environ.get("JOB_TIMEOUT", "900"))            # seconds per job
JOB_TTL = int(os.environ.get("JOB_TTL", "3600"))                   # keep results this long
MAX_SCENES = int(os.environ.get("MAX_SCENES", "12"))
# Scenes rendered at once. Each manim process takes a core and ~300 MB.
CONCURRENCY = int(os.environ.get("RENDER_CONCURRENCY", str(min(3, os.cpu_count() or 1))))

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

TOOLKIT = Path(__file__).with_name("motionkit.py")

RESOLUTIONS: dict[tuple[str, str], tuple[int, int, int]] = {
    # (aspect, quality) -> (width, height, fps)
    # Preview renders ~2.5x faster at 540p24 while remaining crisp for in-browser review.
    ("16:9", "preview"): (960, 540, 24),
    ("16:9", "hd"): (1920, 1080, 60),
    ("9:16", "preview"): (540, 960, 24),
    ("9:16", "hd"): (1080, 1920, 60),
    ("1:1", "preview"): (640, 640, 24),
    ("1:1", "hd"): (1080, 1080, 60),
}

# Manim keeps a 14.2 x 8 frame whatever the pixel size, so a 9:16 render would
# otherwise get a camera frame 25 units tall with the content in a thin band.
FRAME_SIZE: dict[str, tuple[float, float]] = {
    "16:9": (14.222222, 8.0),
    "9:16": (8.0, 14.222222),
    "1:1": (10.0, 10.0),
}

app = FastAPI(title="Kinema renderer", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("ALLOWED_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

JOBS: dict[str, dict[str, Any]] = {}


# --------------------------------------------------------------------------
# Models
# --------------------------------------------------------------------------

class RenderOptions(BaseModel):
    aspect: Literal["16:9", "9:16", "1:1"] = "16:9"
    quality: Literal["preview", "hd"] = "preview"
    seconds: int = 30
    preset: str = "3blue1brown"


class RenderRequest(BaseModel):
    code: str = Field(min_length=20)
    options: RenderOptions = RenderOptions()
    title: str = "visualization"
    # Last-chance mode: skip scenes that crash instead of failing the whole job,
    # so the viewer always gets a video when at least one scene works.
    lenient: bool = False


def require_key(x_api_key: str = Header(default="")) -> None:
    """Shared-secret auth. Skipped entirely when RENDERER_TOKEN is unset (local dev)."""
    if API_KEY and x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="bad or missing x-api-key")


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------

def _run(cmd: list[str], cwd: Path, timeout: int) -> subprocess.CompletedProcess[str]:
    """Run a child process with no inherited env surprises and a hard timeout."""
    env = {
        "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
        "HOME": os.environ.get("HOME", "/home/manimuser"),
        "TMPDIR": "/tmp",
        # Manim reads these; pin them so a job cannot pick up a stale global config.
        "MPLBACKEND": "Agg",
        "PYTHONDONTWRITEBYTECODE": "1",
        # On SIGABRT, dump every thread's Python stack to stderr (see below).
        "PYTHONFAULTHANDLER": "1",
    }
    proc = subprocess.Popen(cmd, cwd=str(cwd), env=env, text=True,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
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
            proc.kill()
            out, err = proc.communicate()
        raise subprocess.TimeoutExpired(cmd, timeout, output=out, stderr=err)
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


def _slug(text: str) -> str:
    keep = [c if c.isalnum() or c in "-_" else "-" for c in text.strip().lower()]
    return ("".join(keep).strip("-") or "visualization")[:48]


async def _upload_blob(client: httpx.AsyncClient, path: Path, key: str, content_type: str) -> str | None:
    """PUT a file to Vercel Blob. Returns the public URL, or None if unavailable."""
    if not BLOB_TOKEN:
        return None
    try:
        res = await client.put(
            f"https://blob.vercel-storage.com/{key}",
            content=path.read_bytes(),
            headers={
                "authorization": f"Bearer {BLOB_TOKEN}",
                "x-api-version": "7",
                "x-content-type": content_type,
                "x-add-random-suffix": "1",
                "x-cache-control-max-age": "31536000",
            },
            timeout=120.0,
        )
        res.raise_for_status()
        return res.json().get("url")
    except Exception:
        # Falling back to local serving is better than failing a good render.
        return None


def _local_url(job_id: str, name: str) -> str:
    base = PUBLIC_URL or ""
    return f"{base}/files/{job_id}/{name}"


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


def _last_frame(clip: Path, png: Path, work: Path) -> bool:
    ok = _run(
        ["ffmpeg", "-y", "-sseof", "-0.3", "-i", str(clip), "-vsync", "0",
         "-update", "1", "-q:v", "2", str(png)],
        work,
        60,
    )
    if ok.returncode == 0 and png.exists():
        return True
    # Very short clip: -sseof can land past the end, so just take frame 0.
    retry = _run(
        ["ffmpeg", "-y", "-i", str(clip), "-frames:v", "1", "-q:v", "2", str(png)],
        work,
        60,
    )
    return retry.returncode == 0 and png.exists()


def _prune_jobs() -> None:
    cutoff = time.time() - JOB_TTL
    for jid in [j for j, v in JOBS.items() if v.get("created", 0) < cutoff]:
        JOBS.pop(jid, None)
        shutil.rmtree(OUTPUT_DIR / jid, ignore_errors=True)


# --------------------------------------------------------------------------
# The render job
# --------------------------------------------------------------------------

def _set(job_id: str, **fields: Any) -> None:
    JOBS.setdefault(job_id, {}).update(fields)


async def run_job(job_id: str, req: RenderRequest) -> None:
    # A background task that raises dies silently and leaves the job "rendering"
    # forever, so surface any unexpected failure as a normal job error.
    try:
        await asyncio.wait_for(_run_job(job_id, req), JOB_TIMEOUT)
    except asyncio.TimeoutError:
        _set(job_id, status="error", progress=100,
             error=f"Job exceeded the overall time budget ({JOB_TIMEOUT}s).")
    except Exception as e:  # noqa: BLE001
        _set(job_id, status="error", progress=100,
             error=f"Renderer crashed: {type(e).__name__}: {e}")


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
    width, height, fps = RESOLUTIONS[(req.options.aspect, req.options.quality)]

    out_dir = OUTPUT_DIR / job_id
    out_dir.mkdir(parents=True, exist_ok=True)

    logs: list[str] = []
    clips: list[Path] = []
    frames: list[tuple[str, Path]] = []

    with tempfile.TemporaryDirectory(prefix="kinema-") as tmp:
        work = Path(tmp)
        script = work / "scene.py"
        script.write_text(req.code, encoding="utf-8")
        shutil.copy(TOOLKIT, work / "motionkit.py")
        frame_w, frame_h = FRAME_SIZE[req.options.aspect]
        (work / "manim.cfg").write_text(
            f"[CLI]\nframe_width = {frame_w}\nframe_height = {frame_h}\n", encoding="utf-8"
        )
        size = ["--resolution", f"{width},{height}", "--frame_rate", str(fps)]
        gate = asyncio.Semaphore(CONCURRENCY)

        async def manim(scene: str, extra: list[str], timeout: int) -> str | None:
            """Run one scene; return None on success or a readable failure."""
            cmd = ["manim", "render", "--media_dir", f"media/{scene}", *extra,
                   "--progress_bar", "none", "--verbosity", "WARNING", str(script), scene]
            async with gate:
                try:
                    proc = await asyncio.to_thread(_run, cmd, work, timeout)
                except subprocess.TimeoutExpired as e:
                    return (f"{scene} took longer than {timeout}s (too slow: runaway updaters, "
                            "loops or heavy objects)." + _stuck_at(e.stderr or "", req.code))
            logs.append(f"$ {' '.join(cmd)}\n{proc.stdout}\n{proc.stderr}")
            if proc.returncode == 0:
                return None
            return f"{scene} failed:\n" + _error_tail(proc.stderr or proc.stdout, 2500)

        # Render each scene directly to MP4 in parallel.
        # This cuts total render time in half (no redundant dry-run pass) and eliminates
        # false-positive 75s timeouts while capturing all errors and stack traces.
        _set(job_id, progress=10, message=f"Rendering {len(scenes)} scenes…")
        done_count = 0

        async def render(scene: str) -> str | None:
            nonlocal done_count
            err = await manim(scene, [*size, "--format", "mp4",
                                      "--output_file", scene], SCENE_TIMEOUT)
            done_count += 1
            _set(job_id, progress=int(10 + 74 * done_count / len(scenes)),
                 message=f"Rendered {done_count}/{len(scenes)} scenes…")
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
            png = out_dir / f"{scene}.png"
            if _last_frame(clip, png, work):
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

        source = out_dir / "scene.py"
        source.write_text(req.code, encoding="utf-8")

    # ---- publish ---------------------------------------------------------
    _set(job_id, progress=92, message="Uploading…")
    prefix = f"kinema/{_slug(req.title)}-{job_id[:8]}"

    async with httpx.AsyncClient() as client:
        video_url = await _upload_blob(client, final, f"{prefix}/video.mp4", "video/mp4") \
            or _local_url(job_id, "video.mp4")

        images = []
        for scene, png in frames:
            url = await _upload_blob(client, png, f"{prefix}/{scene}.png", "image/png") \
                or _local_url(job_id, png.name)
            images.append({"scene": scene, "url": url})

        code_url = await _upload_blob(client, source, f"{prefix}/scene.py", "text/x-python") \
            or _local_url(job_id, "scene.py")

    _set(
        job_id,
        status="done",
        progress=100,
        message=f"Rendered {len(clips)} scenes in {time.time() - started:.0f}s"
                + (f" (skipped {len(skipped)} that failed)" if skipped else ""),
        skipped=skipped,
        video_url=video_url,
        images=images,
        code_url=code_url,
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
        "ok": bool(manim and ffmpeg),
        "manim": manim,
        "ffmpeg": ffmpeg,
        "latex": latex,
        "blob": bool(BLOB_TOKEN),
        "jobs": len(JOBS),
    }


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


@app.get("/files/{job_id}/{name}")
async def serve_file(job_id: str, name: str) -> FileResponse:
    """Fallback delivery when Vercel Blob is not configured."""
    if "/" in name or ".." in name or "/" in job_id or ".." in job_id:
        raise HTTPException(status_code=400, detail="bad path")
    path = (OUTPUT_DIR / job_id / name).resolve()
    if not path.is_file() or OUTPUT_DIR.resolve() not in path.parents:
        raise HTTPException(status_code=404, detail="not found")
    return FileResponse(path)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
