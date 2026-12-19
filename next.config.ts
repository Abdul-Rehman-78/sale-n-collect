import type { NextConfig } from "next";

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Hide Next.js dev "N" floater (e.g. screen recordings). Remove when done.
  devIndicators: false,
  experimental: {
    serverActions: {
      bodySizeLimit: "8mb",
    },
  },
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  async redirects() {
    return [
      { source: "/collections", destination: "/", permanent: false },
      // Insights is disabled (parked in _disabled/insights).
      { source: "/ai", destination: "/", permanent: false },
      { source: "/ai/:path*", destination: "/", permanent: false },
      { source: "/icon", destination: "/icon.svg", permanent: true },
      { source: "/apple-icon", destination: "/apple-icon.png", permanent: true },
      { source: "/pwa/icon-192", destination: "/pwa/jadeedx-erp-icon-192.png", permanent: true },
      { source: "/pwa/icon-512", destination: "/pwa/jadeedx-erp-icon-512.png", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
