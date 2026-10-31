/** Splitting a generated Manim file into its scene classes, shared by server and client. */

export const SCENE_CLASS =
  /^class\s+(\w+)\s*\(\s*(?:StudioScene|Studio3DScene|Scene|MovingCameraScene|ThreeDScene)\s*\)/gm;

/** Split a file into its shared header and one block per scene class, in order. */
export function splitScenes(code: string) {
  const matches = [...code.matchAll(SCENE_CLASS)];
  if (!matches.length) return null;
  return {
    header: code.slice(0, matches[0].index),
    blocks: matches.map((m, i) => ({
      name: m[1],
      code: code.slice(m.index, i + 1 < matches.length ? matches[i + 1].index : code.length),
    })),
  };
}

/**
 * `target` with the classes named in `names` taken from `source` instead. Used
 * to roll back individual polished scenes that came out worse than before.
 */
export function spliceScenes(target: string, source: string, names: string[]): string {
  const into = splitScenes(target);
  const from = splitScenes(source);
  if (!into || !from) return target;
  const originals = new Map(from.blocks.map((b) => [b.name, b.code]));
  return (
    into.header +
    into.blocks
      .map((b) => (names.includes(b.name) && originals.has(b.name) ? originals.get(b.name)! : b.code))
      .join("")
  );
}
