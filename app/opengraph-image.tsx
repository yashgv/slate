import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/brand";

export const alt = "Slate: " + BRAND.tagline;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The share card: the mark at poster size (two frames meeting in one insight) and the promise. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#F7F8FC", position: "relative" }}>
        <svg width="1200" height="630" viewBox="0 0 1200 630" style={{ position: "absolute", inset: 0 }}>
          <defs>
            <linearGradient id="m" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#715BFF" />
              <stop offset="1" stopColor="#41C9D9" />
            </linearGradient>
          </defs>
          <rect x="760" y="120" width="250" height="250" rx="62" fill="none" stroke="#715BFF" strokeWidth="26" />
          <rect x="880" y="240" width="250" height="250" rx="62" fill="none" stroke="#41C9D9" strokeWidth="26" />
          <path d="M880 302 a62 62 0 0 1 62 -62 h68 v68 a62 62 0 0 1 -62 62 h-68 z" fill="url(#m)" />
        </svg>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 80px", width: 700, color: "#172033" }}>
          <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: -1.5 }}>Slate</div>
          <div style={{ fontSize: 66, fontWeight: 700, lineHeight: 1.04, marginTop: 28, letterSpacing: -2.5 }}>{BRAND.tagline}</div>
          <div style={{ fontSize: 26, lineHeight: 1.4, marginTop: 26, color: "#5F6880" }}>{BRAND.short}</div>
        </div>
      </div>
    ),
    size,
  );
}
