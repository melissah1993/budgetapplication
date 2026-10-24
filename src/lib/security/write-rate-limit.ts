/**
 * A signed-in user may only change data so many times per minute on one
 * server instance (G18). The count is in memory: another instance has its
 * own count. Auth's own limits still cover sign-in.
 */

export const WRITE_LIMIT = 60;
export const WRITE_WINDOW_MS = 60_000;

export interface WriteWindow {
  startedAt: number;
  count: number;
}

export function nextWriteWindow(
  current: WriteWindow | undefined,
  now: number,
  limit = WRITE_LIMIT,
  windowMs = WRITE_WINDOW_MS,
): { allowed: boolean; window: WriteWindow } {
  if (!current || now - current.startedAt >= windowMs) {
    return { allowed: true, window: { startedAt: now, count: 1 } };
  }
  if (current.count >= limit) {
    return { allowed: false, window: current };
  }
  return {
    allowed: true,
    window: { startedAt: current.startedAt, count: current.count + 1 },
  };
}

const windows = new Map<string, WriteWindow>();

/** Records one write for this user. False when the window is already full. */
export function consumeWrite(userId: string, now = Date.now()): boolean {
  const result = nextWriteWindow(windows.get(userId), now);
  windows.set(userId, result.window);
  return result.allowed;
}

/** Test hook. Production callers do not reset the count. */
export function resetWriteLimits(): void {
  windows.clear();
}
