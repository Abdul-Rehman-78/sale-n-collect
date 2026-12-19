import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";
import { collectionFlyerById, type CollectionFlyerId } from "@/lib/collections/invoice-services";

const FLYER_DIR = path.join(process.cwd(), "src/lib/collections/mab-flyer");
const ASSET_DIR = path.join(process.cwd(), "public/collections/flyers/mab-consultancy");

let cached: { css: string; sheet: string } | null = null;

function assetMime(file: string): string {
  const lower = file.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/png";
}

function assetDataUrl(file: string): string {
  const bytes = readFileSync(path.join(ASSET_DIR, file));
  return `data:${assetMime(file)};base64,${bytes.toString("base64")}`;
}

const FLYER_ASSETS = ["mab.jpg", "fbr.jpg", "ltba.jpg", "pipfa.jpg", "icma.jpg"] as const;

export function clearCollectionFlyerCache(): void {
  cached = null;
}

/** The supplied flyer CSS and sheet, with logo files inlined for Chromium. */
function loadMabConsultancyFlyer(): { css: string; sheet: string } {
  if (cached) return cached;
  const css = readFileSync(path.join(FLYER_DIR, "flyer.css"), "utf8");
  let sheet = readFileSync(path.join(FLYER_DIR, "flyer-fragment.html"), "utf8");
  for (const file of FLYER_ASSETS) {
    sheet = sheet.replaceAll(`src="${file}"`, `src="${assetDataUrl(file)}"`);
  }
  cached = { css, sheet };
  return cached;
}

export function collectionFlyerMarkup(id: CollectionFlyerId | null): { css: string; sheet: string } {
  if (!collectionFlyerById(id)) return { css: "", sheet: "" };
  return loadMabConsultancyFlyer();
}

/** Standalone A4 document for the Invoice Templates preview. Same sheet as print. */
export function collectionFlyerDocument(id: CollectionFlyerId | null): string | null {
  const { css, sheet } = collectionFlyerMarkup(id);
  if (!sheet) return null;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #fff; overflow: hidden; }
  ${css}
</style>
</head>
<body>
${sheet}
</body>
</html>`;
}
