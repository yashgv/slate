"""Static guard for model-generated Manim scripts.

An AST walk, not a regex sweep: regexes are trivially fooled by string
concatenation and comments, whereas the parse tree tells us exactly which names
are imported and which calls are made.

This is defence in depth, not the only defence. The code still runs in a throwaway
directory, under a wall-clock timeout, as a non-root user, with the container's
network disabled. The guard exists so an obviously-bad script never even starts.
"""

from __future__ import annotations

import ast
from dataclasses import dataclass

# motionkit, picturekit, atlas and diagrams are our own toolkits, copied next to the script; they
# only import manim/numpy/math and pin their star-exports with __all__.
ALLOWED_IMPORT_ROOTS = {"manim", "numpy", "math", "motionkit", "picturekit", "atlas", "diagrams"}

# Builtins that let generated code escape the sandbox or read the filesystem.
BANNED_CALLS = {
    "eval",
    "exec",
    "compile",
    "open",
    "__import__",
    "input",
    "breakpoint",
    "globals",
    "locals",
    "vars",
    "getattr",
    "setattr",
    "delattr",
    "memoryview",
}

# Dunder attributes are the usual route out of a restricted namespace.
BANNED_ATTRS = {
    "__subclasses__",
    "__globals__",
    "__builtins__",
    "__bases__",
    "__mro__",
    "__code__",
    "__closure__",
    "__dict__",
    "__getattribute__",
    "__reduce__",
    "__class__",
}

# Manim APIs that touch the filesystem, the network or external binaries.
# (SVG art is reached through motionkit's prop(name), which only opens our own files.)
BANNED_MANIM = {
    "SVGMobject",
    "ImageMobject",
    "add_sound",
    "set_file_writer",
    "open_file",
}

SCENE_BASES = {
    "Scene", "MovingCameraScene", "ZoomedScene", "ThreeDScene", "VectorScene",
    "StudioScene", "Studio3DScene",
}

MAX_SOURCE_BYTES = 200_000


@dataclass
class GuardResult:
    ok: bool
    problems: list[str]
    scenes: list[str]


def _root(module: str | None) -> str:
    return (module or "").split(".")[0]


def inspect_script(source: str) -> GuardResult:
    """Parse the script, reject anything outside the allowlist, list its scenes."""
    problems: list[str] = []

    if len(source.encode("utf-8")) > MAX_SOURCE_BYTES:
        return GuardResult(False, ["script is larger than 200 KB"], [])

    try:
        tree = ast.parse(source)
    except SyntaxError as e:
        return GuardResult(False, [f"syntax error on line {e.lineno}: {e.msg}"], [])

    scenes: list[str] = []

    for node in ast.walk(tree):
        # --- imports -------------------------------------------------------
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = _root(alias.name)
                if root not in ALLOWED_IMPORT_ROOTS:
                    problems.append(f"line {node.lineno}: import of '{alias.name}' is not allowed")
        elif isinstance(node, ast.ImportFrom):
            if node.level:  # relative import
                problems.append(f"line {node.lineno}: relative imports are not allowed")
            root = _root(node.module)
            if root not in ALLOWED_IMPORT_ROOTS:
                problems.append(f"line {node.lineno}: import from '{node.module}' is not allowed")

        # --- calls ---------------------------------------------------------
        elif isinstance(node, ast.Call):
            func = node.func
            if isinstance(func, ast.Name):
                if func.id in BANNED_CALLS:
                    problems.append(f"line {node.lineno}: call to '{func.id}' is not allowed")
                if func.id in BANNED_MANIM:
                    problems.append(
                        f"line {node.lineno}: '{func.id}' needs external assets and is not allowed"
                    )
            elif isinstance(func, ast.Attribute) and func.attr in BANNED_MANIM:
                problems.append(f"line {node.lineno}: '{func.attr}' is not allowed")

        # --- attribute escapes ---------------------------------------------
        elif isinstance(node, ast.Attribute):
            if node.attr in BANNED_ATTRS:
                problems.append(f"line {node.lineno}: attribute '{node.attr}' is not allowed")

    # Scene discovery walks tree.body directly so the list keeps source order,
    # which is the order the scenes are concatenated in.
    for node in tree.body:
        if not isinstance(node, ast.ClassDef):
            continue
        base_names = set()
        for base in node.bases:
            if isinstance(base, ast.Name):
                base_names.add(base.id)
            elif isinstance(base, ast.Attribute):
                base_names.add(base.attr)
        if base_names & SCENE_BASES:
            scenes.append(node.name)

    # Dunder name access outside attributes (e.g. a bare __builtins__ lookup).
    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and node.id in BANNED_ATTRS:
            problems.append(f"line {node.lineno}: name '{node.id}' is not allowed")

    if not scenes:
        problems.append("no Scene subclass found — nothing to render")

    # Preserve source order but drop duplicates.
    seen: set[str] = set()
    ordered = [s for s in scenes if not (s in seen or seen.add(s))]

    return GuardResult(ok=not problems, problems=problems, scenes=ordered)
