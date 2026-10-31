import { ImageResponse } from "next/og";
import { describe, plainMath } from "@/lib/trace/describe";
import * as traces from "@/lib/trace/store";
import { sharedView } from "@/lib/trace/view";

export const alt = "A checked maths explanation on Slate";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The share card: the actual problem and the actual answer, large enough to read in a feed. */
export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await traces.byToken(token);
  const v = t ? sharedView(t) : null;
  const d = v ? describe(v.diagnosis) : null;
  const answer = v?.diagnosis.expected ? plainMath(v.diagnosis.expected.latex) : null;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#F7F8FC", color: "#172033", padding: 72 }}>
        <div style={{ display: "flex", fontSize: 34, fontWeight: 700, color: "#5B44F2" }}>Slate Trace</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 30, color: "#5F6880" }}>{d?.topic ?? "Maths, explained"}</div>
          <div style={{ fontSize: 72, fontWeight: 700, marginTop: 16, letterSpacing: -1 }}>{d?.problem ?? "Find where it breaks"}</div>
          {answer && <div style={{ fontSize: 48, marginTop: 24, color: "#4ade80" }}>{"= " + answer}</div>}
        </div>
        <div style={{ fontSize: 26, color: "#5F6880" }}>Checked step by step · explore it · try one yourself</div>
      </div>
    ),
    size,
  );
}
