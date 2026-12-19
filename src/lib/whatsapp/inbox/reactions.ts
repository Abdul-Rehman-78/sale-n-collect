import type { InboxPayload } from "./types";

/**
 * Returns a copy of `payload` with `sender`'s reaction set, replaced, or removed.
 * An empty or missing emoji means the customer removed their reaction.
 */
export function applyReactionToPayload<T extends InboxPayload>(
  payload: T,
  sender: string,
  emoji: string | undefined,
): T {
  const reactions = { ...payload.reactions };
  if (emoji?.trim()) reactions[sender] = emoji.trim();
  else delete reactions[sender];
  const { reactions: _previous, ...rest } = payload;
  void _previous;
  return (Object.keys(reactions).length ? { ...rest, reactions } : rest) as T;
}

/** Groups reactions by emoji, preserving first-seen order, for display. */
export function summarizeReactions(reactions: Record<string, string> | undefined) {
  const counts = new Map<string, number>();
  for (const emoji of Object.values(reactions ?? {})) counts.set(emoji, (counts.get(emoji) ?? 0) + 1);
  return [...counts].map(([emoji, count]) => ({ emoji, count }));
}
