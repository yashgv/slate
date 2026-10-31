"""Readable errors from Manim's tracebacks.

Manim prints rich, boxed tracebacks: twenty-odd frames, mostly inside the
library, each with a code excerpt cut off at the box edge. Kept as raw text
and capped by length, what survives is the end, which is all library frames.
The one line that matters, the generated script's own line, gets cut. A
repair model asked to fix "ValueError: operands could not be broadcast" with
no idea which line raised it guesses, and keeps guessing.

compact_traceback() rebuilds it as: the script's own frames with their full
source lines (taken from the script itself, not the cut-off excerpt), the
last two library frames for context, and the exception.
"""

from __future__ import annotations

import re

_BOX = re.compile(r"[│╭╮╰╯─━┃]")
_FRAME = re.compile(r"(\S+\.py):(\d+)\s+in\s+(\w+)")


def compact_traceback(text: str, code: str, script_name: str = "scene.py") -> str | None:
    """The traceback in `text`, rebuilt around the script's own lines; None if
    `text` holds no rich traceback (the caller then falls back to the raw tail)."""
    if "Traceback (most recent call last)" not in text or "╰" not in text:
        return None
    box, _, rest = text.rpartition("╰")
    after = rest.split("\n", 1)[1] if "\n" in rest else ""
    body = _BOX.sub(" ", box)

    frames = [(m.group(1), int(m.group(2)), m.group(3)) for m in _FRAME.finditer(body)]
    own = [f for f in frames if "site-packages" not in f[0] and f[0].endswith("/" + script_name)]
    library = [f for f in frames if "site-packages" in f[0]]
    source = code.splitlines()

    lines = ["Traceback (the scene's own lines first, then where it failed inside the library):"]
    for _, num, fn in own:
        src = source[num - 1].strip() if 0 < num <= len(source) else ""
        lines.append(f"  {script_name} line {num} in {fn}: {src}")
    for path, num, fn in library[-2:]:
        lines.append(f"  ... {path.split('site-packages/')[-1]}:{num} in {fn}")
    exception = [ln.rstrip() for ln in after.splitlines() if ln.strip()]
    lines.extend(exception[:8])
    return "\n".join(lines) if (own or exception) else None
