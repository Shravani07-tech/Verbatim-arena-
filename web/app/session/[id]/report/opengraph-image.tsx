import { ImageResponse } from "next/og";
import { fetchSession, summarize } from "@/lib/serverSession";

export const alt = "Verbatim Arena fact-check report";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The share card: the heading and three verdict counts, in the app's evidence-sheet colours.
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await fetchSession(id);
  const m = s ? summarize(s) : null;
  const cells: [string, number, string][] = m
    ? [
        ["Supported", m.supported, "#17734a"],
        ["Contradicted", m.contradicted, "#c22f2a"],
        ["Unverifiable", m.unverifiable, "#5c6475"],
      ]
    : [];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#f5f6f8", padding: 64, color: "#18202e" }}>
        <div style={{ display: "flex", fontSize: 30, color: "#4a5468" }}>
          <span style={{ fontStyle: "italic", marginRight: 10 }}>Verbatim</span>
          <span style={{ fontWeight: 700 }}>Arena</span>
          <span style={{ marginLeft: 24 }}>fact-check report</span>
        </div>
        <div style={{ display: "flex", marginTop: 40, fontSize: m && m.heading.length > 60 ? 52 : 64, fontWeight: 700, lineHeight: 1.1, letterSpacing: -1.5 }}>
          {m ? m.heading.slice(0, 110) : "Every verdict comes with the sentence that proves it."}
        </div>
        <div style={{ display: "flex", marginTop: "auto", gap: 56 }}>
          {cells.map(([label, n, color]) => (
            <div key={label} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 96, fontWeight: 700, color, lineHeight: 1 }}>{n}</span>
              <span style={{ fontSize: 30, color: "#4a5468", marginTop: 8 }}>{label}</span>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", marginTop: 40, height: 14, width: 260, background: "#ffe45c" }} />
      </div>
    ),
    size,
  );
}
