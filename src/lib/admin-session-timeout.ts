export const ADMIN_SESSION_TIMEOUT_MS = 15 * 60 * 1000;
export const ADMIN_ACTIVITY_STORAGE_KEY = "ark_admin_last_active";

interface StoredActivity {
  userId: string;
  timestamp: number;
}

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readAdminLastActive(userId: string): number | null {
  const storage = getStorage();
  if (!storage || !userId) return null;
  try {
    const raw = storage.getItem(ADMIN_ACTIVITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredActivity>;
    if (
      parsed.userId === userId &&
      typeof parsed.timestamp === "number" &&
      Number.isFinite(parsed.timestamp)
    ) {
      return parsed.timestamp;
    }
  } catch {
    return null;
  }
  return null;
}

export function writeAdminLastActive(userId: string, timestamp = Date.now()): void {
  const storage = getStorage();
  if (!storage || !userId) return;
  try {
    const payload: StoredActivity = { userId, timestamp };
    storage.setItem(ADMIN_ACTIVITY_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function clearAdminLastActive(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(ADMIN_ACTIVITY_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function isAdminSessionExpired(
  userId: string,
  now = Date.now(),
  timeoutMs = ADMIN_SESSION_TIMEOUT_MS,
): boolean {
  const lastActive = readAdminLastActive(userId);
  if (lastActive === null) return false;
  return now - lastActive >= timeoutMs;
}
