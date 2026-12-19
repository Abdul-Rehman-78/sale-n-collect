import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const rows = JSON.parse(fs.readFileSync(path.join(root, "scripts/fbr-hs-pct-tariff.json"), "utf8"));

const STOP = new Set([
  "the", "and", "for", "with", "from", "that", "this", "item", "goods", "service", "services",
  "other", "not", "elsewhere", "specified", "included", "parts", "thereof",
]);

function norm(n) {
  return n.replace(/^[A-Za-z]{2,5}-\d+\s*·\s*/i, "").trim();
}

const ALIASES = {
  gas: ["cng", "lpg", "lng", "gases"],
  cylinder: ["cylinders", "cylindrical"],
  chambers: ["chamber", "cylinder", "cylinders"],
  chamber: ["cylinder", "cylinders", "chambers"],
};
function variants(tok) {
  const v = new Set([tok]);
  if (tok.endsWith("ies")) v.add(`${tok.slice(0, -3)}y`);
  if (tok.endsWith("es")) v.add(tok.slice(0, -2));
  if (tok.endsWith("s")) v.add(tok.slice(0, -1));
  for (const a of ALIASES[tok] || []) v.add(a);
  return [...v];
}
function matches(d, tok) {
  return variants(tok).some((v) => v.length >= 3 && d.includes(v));
}
function tokens(n) {
  return [...new Set(
    norm(n).toLowerCase().replace(/[^\w\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)),
  )];
}

function find(name) {
  const t = tokens(name);
  const ql = norm(name).toLowerCase();
  const scrap = /\b(scrap|waste)\b/.test(ql);
  let best = null;
  for (const row of rows) {
    const d = row.description.toLowerCase();
    let s = 0;
    let matched = 0;
    for (const tok of t) {
      if (!matches(d, tok)) continue;
      matched++;
      s += tok.length >= 6 ? 3 : 2;
    }
    if (matched >= 2) s += 4;
    if (!scrap && /\b(waste|scrap)\b/.test(d)) s -= 6;
    if (s <= 0 || !matched) continue;
    if (!best || s > best.s || (s === best.s && row.description.length < best.description.length)) {
      best = { ...row, s, matched };
    }
  }
  if (!best || !best.matched) return null;
  if (best.s < 2) return null;
  if (t.length >= 2 && best.matched === 1 && best.s < 3) return null;
  return best;
}

console.log("tokens", tokens("compressor for gas cylinder"));
console.log(find("compressor for gas cylinder"));
console.log(find("ITM-0005 · compressor for gas cylinder"));
console.log("gas chambers", tokens("Gas chambers"), find("Gas chambers"));
console.log(
  "gas sample",
  rows.filter((r) => /\bgas\b/i.test(r.description)).slice(0, 5),
);
