import { afterEach, expect, it, vi } from "vitest";
import { waitForLocalePaint } from "./locale-transition";

afterEach(() => vi.unstubAllGlobals());
it("waits for the Urdu font and committed frames before completing a language change", async () => {
  let fontReady!: () => void;
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("document", { fonts: { load: () => new Promise<void>((resolve) => { fontReady = resolve; }) } });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.push(callback); return frames.length; });
  let settled = false;
  const task = waitForLocalePaint("ur-ar").then(() => { settled = true; });
  await Promise.resolve();
  expect(settled).toBe(false);
  expect(frames).toHaveLength(0);
  fontReady();
  await Promise.resolve();
  frames.shift()?.(0);
  await Promise.resolve();
  expect(settled).toBe(false);
  frames.shift()?.(16);
  await task;
  expect(settled).toBe(true);
});
