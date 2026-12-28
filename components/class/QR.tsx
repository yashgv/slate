"use client";

import * as React from "react";
import qrcode from "qrcode-generator";

/** A QR code as one SVG path: always dark on white with a quiet zone, so cameras read it in either theme. */
export function QR({ text, className }: { text: string; className?: string }) {
  const { d, n } = React.useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(text);
    q.make();
    const size = q.getModuleCount();
    let path = "";
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (q.isDark(r, c)) path += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { d: path, n: size + 8 };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${n} ${n}`} className={className} role="img" aria-label="QR code to join" shapeRendering="crispEdges">
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#111827" />
    </svg>
  );
}
