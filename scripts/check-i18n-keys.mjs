import { pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url);

async function loadTsExport(relativePath, exportName) {
  const full = new URL(relativePath, root).pathname.replace(/^\/([A-Z]:)/, "$1");
  const mod = await import(pathToFileURL(full).href);
  return mod[exportName];
}

function keysOf(obj) {
  return Object.keys(obj).sort();
}

function diff(a, b) {
  const missing = a.filter((k) => !b.includes(k));
  const extra = b.filter((k) => !a.includes(k));
  return { missing, extra };
}

async function main() {
  const { buildNavMessages } = await import(pathToFileURL(new URL("../src/lib/i18n/nav-messages.ts", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")).href);
  const STATIC_EN = await loadTsExport("src/lib/i18n/static-en.ts", "STATIC_EN");
  const STATIC_UR = await loadTsExport("src/lib/i18n/static-ur.ts", "STATIC_UR");
  const STATIC_UR_AR = await loadTsExport("src/lib/i18n/static-ur-ar.ts", "STATIC_UR_AR");
  const NAV_UR = await loadTsExport("src/lib/i18n/nav-ur.ts", "NAV_UR");
  const NAV_UR_AR = await loadTsExport("src/lib/i18n/nav-ur-ar.ts", "NAV_UR_AR");

  const enStatic = keysOf(STATIC_EN);
  const enNav = keysOf(buildNavMessages());
  const fullEn = [...new Set([...enNav, ...enStatic])].sort();

  let failed = false;

  for (const [name, messages] of [
    ["STATIC_UR", STATIC_UR],
    ["STATIC_UR_AR", STATIC_UR_AR],
  ]) {
    const ks = keysOf(messages);
    const { missing, extra } = diff(enStatic, ks);
    const empty = ks.filter((k) => !String(messages[k] ?? "").trim());
    if (missing.length || extra.length || empty.length) {
      failed = true;
      console.error(`[i18n] ${name} parity failed`);
      if (missing.length) console.error("  missing:", missing.slice(0, 20), missing.length > 20 ? `…+${missing.length - 20}` : "");
      if (extra.length) console.error("  extra:", extra.slice(0, 20));
      if (empty.length) console.error("  empty:", empty.slice(0, 20));
    }
  }

  for (const [name, messages] of [
    ["NAV_UR", NAV_UR],
    ["NAV_UR_AR", NAV_UR_AR],
  ]) {
    const ks = keysOf(messages);
    const navUrKeys = keysOf(NAV_UR);
    const { missing, extra } = diff(navUrKeys, ks);
    const empty = ks.filter((k) => !String(messages[k] ?? "").trim());
    if (missing.length || extra.length || empty.length) {
      failed = true;
      console.error(`[i18n] ${name} nav parity failed`);
      if (missing.length) console.error("  missing:", missing.slice(0, 20));
      if (extra.length) console.error("  extra:", extra.slice(0, 20));
      if (empty.length) console.error("  empty:", empty.slice(0, 20));
    }
  }

  const urArFull = { ...buildNavMessages(), ...STATIC_UR_AR, ...NAV_UR_AR };
  const missingFull = fullEn.filter((k) => !urArFull[k]?.trim());
  if (missingFull.length) {
    failed = true;
    console.error(`[i18n] ur-ar full catalog missing ${missingFull.length} keys`, missingFull.slice(0, 30));
  }

  if (failed) {
    process.exit(1);
  }
  console.log(`[i18n] OK — ${fullEn.length} keys, static ${enStatic.length}, nav overlay ${keysOf(NAV_UR).length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
