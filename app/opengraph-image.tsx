import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/brand";

export const alt = "Slate: " + BRAND.tagline;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Drawn once, when the site is built.
export const dynamic = "force-static";

/** The share card: the promise, and the slipped dot at poster size. */
export default async function OpenGraphImage() {
  const gabarito = await readFile(join(process.cwd(), "assets/fonts/Gabarito-ExtraBold.ttf"));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#FFCB1F", color: "#152C2E", fontFamily: "Gabarito", position: "relative" }}>
        <svg width="1200" height="630" viewBox="0 0 1200 630" style={{ position: "absolute", inset: 0 }}>
          <path d="M985 45a180 180 0 0 0 0 360z" fill="#152C2E" />
          <path d="M984 225a180 180 0 0 1 0 360z" fill="#152C2E" />
        </svg>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 72px", width: 790 }}>
          <div style={{ fontSize: 50, fontWeight: 800, letterSpacing: -1.5 }}>Slate</div>
          <div style={{ fontSize: 84, fontWeight: 800, lineHeight: 0.95, letterSpacing: -2.5 }}>{BRAND.tagline}</div>
          <div style={{ fontSize: 27, lineHeight: 1.35, width: 600 }}>{BRAND.short}</div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Gabarito", data: gabarito, weight: 800 }] },
  );
}
