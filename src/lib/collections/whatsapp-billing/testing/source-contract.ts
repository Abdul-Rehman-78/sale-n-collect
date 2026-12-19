import { readFileSync } from "node:fs";
import { join } from "node:path";

export function repoFile(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

export function expectSourceIncludes(rel: string, ...needles: string[]) {
  const src = repoFile(rel);
  for (const needle of needles) {
    if (!src.includes(needle)) {
      throw new Error(`Expected ${rel} to include: ${needle}`);
    }
  }
}
