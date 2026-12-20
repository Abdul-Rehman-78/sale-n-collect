import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

// The supplied vector is the source for every app icon; rerun after changing it.
const root = new URL("../", import.meta.url);
const source = await readFile(new URL("public/branding/jadeedx-erp-logo.svg", root));
await mkdir(new URL("public/pwa/", root), { recursive: true });

async function png(size, path, maskable = false) {
  // A white canvas keeps the green mark legible on every launcher background.
  // Extra padding keeps the entire cube inside the maskable icon's safe circle.
  const artworkSize = maskable ? Math.round(size * 0.82) : size;
  const artwork = await sharp(source).resize(artworkSize, artworkSize).png().toBuffer();
  const buffer = await sharp({
    create: { width: size, height: size, channels: 4, background: "#ffffff" },
  }).composite([{ input: artwork, gravity: "centre" }]).png().toBuffer();
  await writeFile(new URL(path, root), buffer);
  return buffer;
}

await png(180, "src/app/apple-icon.png");
await png(512, "public/branding/jadeedx-erp-logo.png");
for (const size of [192, 512]) {
  await png(size, `public/pwa/jadeedx-erp-icon-${size}.png`);
  await png(size, `public/pwa/jadeedx-erp-maskable-${size}.png`, true);
}

// ICO supports embedded PNGs: include both legacy and high-density favicon sizes.
const sizes = [16, 32, 48];
const svg = source.toString("utf8");
// The favicon's white tile also keeps the dark green letters visible in dark tabs.
const faviconSource = Buffer.from(svg.replace(
  "</defs>",
  '</defs><rect x="84" y="88" width="1088" height="1088" rx="196" fill="#fff"/>'
));
const images = await Promise.all(sizes.map((size) => sharp(faviconSource).resize(size, size).png().toBuffer()));
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
images.forEach((buffer, index) => {
  const entry = 6 + index * 16;
  header[entry] = sizes[index];
  header[entry + 1] = sizes[index];
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(buffer.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += buffer.length;
});
await writeFile(new URL("src/app/favicon.ico", root), Buffer.concat([header, ...images]));
await writeFile(new URL("src/app/icon.svg", root), faviconSource);
console.log(`Generated Amekit Sales and Collect logo, favicon, Apple and PWA icons from ${fileURLToPath(new URL("public/branding/jadeedx-erp-logo.svg", root))}`);
