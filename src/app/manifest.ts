import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Amekit Sales and Collect",
    short_name: "Amekit Sales and Collect",
    description: "FBR-compliant digital invoicing ERP for Pakistani SMEs.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f1f0ec",
    theme_color: "#274b3f",
    icons: [
      {
        src: "/pwa/jadeedx-erp-icon-192.png?v=erp-cube-green-v1",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa/jadeedx-erp-icon-512.png?v=erp-cube-green-v1",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa/jadeedx-erp-maskable-192.png?v=erp-cube-green-v1",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/pwa/jadeedx-erp-maskable-512.png?v=erp-cube-green-v1",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
