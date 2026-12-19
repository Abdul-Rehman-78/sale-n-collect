/** Stable manual send key from the compose dialog (one key per dialog open). */
export function buildManualEmailEventKey(userId: string, clientIdempotencyKey: string): string {
  return `manual:${userId}:${clientIdempotencyKey.trim()}`;
}

export function buildEmailEventKey(params: {
  trigger: string;
  reminderIndex?: number;
  manualResend?: boolean;
  userId?: string;
}): string {
  if (params.manualResend && params.userId) {
    return `manual:${params.userId}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
  }
  if (params.reminderIndex != null) {
    return `reminder:${params.reminderIndex}`;
  }
  return `auto:${params.trigger}`;
}

export function isDuplicateSendError(message: string): boolean {
  return /duplicate|unique|idempotency/i.test(message);
}
