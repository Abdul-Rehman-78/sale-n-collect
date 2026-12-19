/**
 * One-time / occasional: parse hscodes_fbr.pdf into scripts/fbr-hs-pct-tariff.json
 * Run: node scripts/build-fbr-hs-from-pdf.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractText } from "unpdf";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pdfPath = path.join(root, "hscodes_fbr.pdf");
const outPath = path.join(root, "scripts", "fbr-hs-pct-tariff.json");

function parseRows(text) {
  const re = /(\d{4}\.\d{4})\s+(-+\s*)*([^\n]+)/g;
  const rows = [];
  const seen = new Set();
  let match;
  while ((match = re.exec(text)) !== null) {
    const hsCode = match[1];
    let description = match[3].replace(/\s+\d{1,2}\s*$/, "").trim();
    if (description.length < 4) continue;
    const key = `${hsCode}|${description}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ hsCode, description });
  }
  return rows;
}

async function main() {
  if (!fs.existsSync(pdfPath)) {
    console.error(`Missing ${pdfPath}`);
    process.exit(1);
  }
  const buf = fs.readFileSync(pdfPath);
  const result = await extractText(new Uint8Array(buf), { mergePages: false });
  const text = result.text.join("\n");
  const rows = parseRows(text);
  fs.writeFileSync(outPath, JSON.stringify(rows));
  console.log(`Wrote ${rows.length} HS rows to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
