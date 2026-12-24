import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  ADMIN_ACTIVITY_STORAGE_KEY,
  ADMIN_SESSION_TIMEOUT_MS,
  clearAdminLastActive,
  isAdminSessionExpired,
  readAdminLastActive,
  writeAdminLastActive,
} from "@/lib/admin-session-timeout";

describe("admin session timeout", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    });
  });

  it("uses a 15-minute maximum session timeout", () => {
    expect(ADMIN_SESSION_TIMEOUT_MS).toBe(15 * 60 * 1000);
  });

  it("expires sessions after 15 minutes away from the page", () => {
    const t0 = 1_000_000;
    writeAdminLastActive("admin-1", t0);

    expect(readAdminLastActive("admin-1")).toBe(t0);
    expect(isAdminSessionExpired("admin-1", t0 + 14 * 60 * 1000)).toBe(false);
    expect(isAdminSessionExpired("admin-1", t0 + 15 * 60 * 1000)).toBe(true);
  });

  it("ignores stored timestamps belonging to a different user and clears cleanly", () => {
    writeAdminLastActive("admin-1", 1000);
    expect(readAdminLastActive("admin-2")).toBeNull();
    expect(isAdminSessionExpired("admin-2", 999_999_999)).toBe(false);

    clearAdminLastActive();
    expect(window.localStorage.getItem(ADMIN_ACTIVITY_STORAGE_KEY)).toBeNull();
    expect(readAdminLastActive("admin-1")).toBeNull();
  });
});
