import { describe, expect, it } from "vitest";
import { mapWithConcurrency } from "./concurrency";

describe("mapWithConcurrency", () => {
  it("runs every task while respecting the concurrency bound", async () => {
    let active = 0;
    let maximum = 0;
    const completed: number[] = [];
    await mapWithConcurrency(Array.from({ length: 9 }, (_, index) => index), 3, async (item) => {
      active++;
      maximum = Math.max(maximum, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      completed.push(item);
      active--;
    });
    expect(maximum).toBe(3);
    expect(completed.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
