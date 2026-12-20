import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";

export const alt = "Amekit Sales and Collect — FBR-compliant digital invoicing for Pakistani SMEs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  const logo = await readFile(path.join(process.cwd(), "public/branding/jadeedx-erp-logo.png"));
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "linear-gradient(135deg, #274b3f 0%, #1a3329 55%, #141414 100%)",
          color: "#f7faf3",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {/* ImageResponse renders this embedded PNG directly, without an image optimizer. */}
          <img
            src={`data:image/png;base64,${logo.toString("base64")}`}
            alt=""
            width={72}
            height={72}
            style={{
              width: 72,
              height: 72,
              borderRadius: 18,
            }}
          />
          <div style={{ fontSize: 28, fontWeight: 600, opacity: 0.9 }}>Amekit Sales and Collect</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.05, maxWidth: 900 }}>
            FBR-compliant invoicing for Pakistani SMEs
          </div>
          <div style={{ marginTop: 24, fontSize: 28, color: "#c6f08c" }}>
            Digital invoices · NTN/STRN · Print templates
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
