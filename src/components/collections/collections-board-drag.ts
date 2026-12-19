/** Drag highlight state for the Collections board. Idle drags ignore late over events. */
export type BoardDragState = {
  activeId: string | null;
  overId: string | null;
};

export type BoardDragEvent =
  | { type: "start"; activeId: string }
  | { type: "over"; overId: string | null }
  | { type: "end" }
  | { type: "cancel" };

export const idleBoardDrag: BoardDragState = { activeId: null, overId: null };

export function reduceBoardDrag(state: BoardDragState, event: BoardDragEvent): BoardDragState {
  switch (event.type) {
    case "start":
      return { activeId: event.activeId, overId: null };
    case "over": {
      if (!state.activeId) return state;
      if (state.overId === event.overId) return state;
      return { ...state, overId: event.overId };
    }
    case "end":
    case "cancel":
      return state.activeId || state.overId ? idleBoardDrag : state;
    default:
      return state;
  }
}
