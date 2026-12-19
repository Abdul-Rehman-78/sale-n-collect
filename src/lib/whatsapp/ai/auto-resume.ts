/** A conversation flagged "needs human" goes back to the AI after this long with no new trigger. */
export const AI_AUTO_RESUME_MS = 24 * 60 * 60 * 1000;

function toTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

/** True when a needs-human flag set at `needsHumanSince` is 24 hours old or older. */
export function isAutoResumeDue(needsHumanSince: string | null | undefined, now = Date.now()): boolean {
  const since = toTime(needsHumanSince);
  if (since === null) return false;
  return now - since >= AI_AUTO_RESUME_MS;
}

/** The moment the AI resumes on its own, or null when the conversation is not flagged. */
export function autoResumeAt(needsHumanSince: string | null | undefined): string | null {
  const since = toTime(needsHumanSince);
  return since === null ? null : new Date(since + AI_AUTO_RESUME_MS).toISOString();
}
