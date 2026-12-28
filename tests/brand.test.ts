import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** The palette is read from the stylesheet itself, so a colour can't drift out of contrast unnoticed. */
const css = readFileSync("app/globals.css", "utf8").replace(/\r\n/g, "\n");
const block = (start: string) => {
  const i = css.indexOf(start);
  expect(i, start).toBeGreaterThan(-1);
  return Object.fromEntries([...css.slice(i, css.indexOf("\n  }", i)).matchAll(/--([\w-]+): ([\d.]+) ([\d.]+)% ([\d.]+)%;/g)].map((m) => [m[1], [+m[2], +m[3] / 100, +m[4] / 100] as const]));
};
const light = block("  :root {");
const THEMES = { light, dark: { ...light, ...block("  .dark {") }, yellow: { ...light, ...block("  .on-brand, html") } } as const;

const lum = ([h, s, l]: readonly [number, number, number]) => {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(0) + 0.7152 * f(8) + 0.0722 * f(4);
};
const contrast = (a: readonly [number, number, number], b: readonly [number, number, number]) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe.each(Object.entries(THEMES))("the %s palette", (_, t) => {
  const pairs = [
    ...["foreground", "muted-foreground", "success", "rose", "warning", "destructive", "primary"].flatMap((f) => ["background", "card"].map((b) => [f, b])),
    ["muted-foreground", "secondary"], ["primary-foreground", "primary"], ["accent-foreground", "accent"], ["foreground", "accent"], ["destructive-foreground", "destructive"],
  ];
  it.each(pairs)("%s on %s can be read", (f, b) => {
    expect(contrast(t[f], t[b])).toBeGreaterThanOrEqual(4.5);
  });
});
