import { describe, expect, it } from "vitest";
import { idleBoardDrag, reduceBoardDrag } from "@/components/collections/collections-board-drag";

describe("reduceBoardDrag", () => {
  it("highlights the grabbed card and only the column under the pointer", () => {
    const started = reduceBoardDrag(idleBoardDrag, { type: "start", activeId: "rcv-1" });
    expect(started).toEqual({ activeId: "rcv-1", overId: null });

    const overSent = reduceBoardDrag(started, { type: "over", overId: "sent" });
    const overPaid = reduceBoardDrag(overSent, { type: "over", overId: "paid" });
    expect(overPaid).toEqual({ activeId: "rcv-1", overId: "paid" });
    expect(reduceBoardDrag(overPaid, { type: "over", overId: "paid" })).toBe(overPaid);
  });

  it("clears highlights when the pointer leaves, the drag ends, or it is cancelled", () => {
    const dragging = reduceBoardDrag(
      reduceBoardDrag(idleBoardDrag, { type: "start", activeId: "rcv-1" }),
      { type: "over", overId: "invoiced" },
    );

    expect(reduceBoardDrag(dragging, { type: "over", overId: null })).toEqual({
      activeId: "rcv-1",
      overId: null,
    });
    expect(reduceBoardDrag(dragging, { type: "end" })).toEqual(idleBoardDrag);
    expect(reduceBoardDrag(dragging, { type: "cancel" })).toEqual(idleBoardDrag);
  });

  it("ignores a late drag-over after cancel so a highlight cannot stick", () => {
    const cancelled = reduceBoardDrag(
      reduceBoardDrag(idleBoardDrag, { type: "start", activeId: "rcv-1" }),
      { type: "cancel" },
    );
    expect(reduceBoardDrag(cancelled, { type: "over", overId: "paid" })).toBe(cancelled);
    expect(reduceBoardDrag(cancelled, { type: "end" })).toBe(cancelled);
  });
});
