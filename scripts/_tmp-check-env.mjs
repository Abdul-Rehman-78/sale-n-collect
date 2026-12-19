import fs from "node:fs";
const t = fs.readFileSync(".env.local", "utf8");
const keys = t
  .split(/\r?\n/)
  .map((l) => l.split("=")[0])
  .filter((k) => k && !k.startsWith("#"));
console.log(keys.join("\n"));
const raw = (t.match(/^SUPABASE_URL=(.*)$/m) || [])[1] || "";
const url = raw.trim().replace(/^["']|["']$/g, "");
try {
  console.log("HOST", new URL(url).host);
} catch {
  console.log("HOST_PARSE_FAIL");
}
