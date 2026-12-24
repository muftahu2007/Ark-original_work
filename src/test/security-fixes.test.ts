import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const adminMocks = {
  from: vi.fn(),
  rpc: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  listUsers: vi.fn(),
  updateUserById: vi.fn(),
};

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (...args: unknown[]) => adminMocks.from(...args),
    rpc: (...args: unknown[]) => adminMocks.rpc(...args),
    auth: {
      admin: {
        createUser: (...args: unknown[]) => adminMocks.createUser(...args),
        deleteUser: (...args: unknown[]) => adminMocks.deleteUser(...args),
        listUsers: (...args: unknown[]) => adminMocks.listUsers(...args),
        updateUserById: (...args: unknown[]) => adminMocks.updateUserById(...args),
      },
    },
  },
}));

import {
  handoverAdminAccount,
  recordFailedLoginAttempt,
  setStaffAccountActive,
  setupFirstAdminAccount,
} from "@/lib/accounts.server";
import { assertAdminSurface, checkSurfaceRequest } from "@/lib/app-surface";
import { PHOTO_MAX_BYTES } from "@/lib/catalog";
import { createRollbackToken, verifyRollbackToken } from "@/lib/cloudinary.server";
import { handleAdminPhotoUpload } from "@/lib/photos.server";

describe("A1: setupFirstAdminAccount with ADMIN_SETUP_TOKEN", () => {
  const originalToken = process.env["ADMIN_SETUP_TOKEN"];

  afterEach(() => {
    if (originalToken === undefined) delete process.env["ADMIN_SETUP_TOKEN"];
    else process.env["ADMIN_SETUP_TOKEN"] = originalToken;
    vi.clearAllMocks();
  });

  it("refuses setup when ADMIN_SETUP_TOKEN is unset or shorter than 32 chars", async () => {
    delete process.env["ADMIN_SETUP_TOKEN"];
    await expect(
      setupFirstAdminAccount("a@b.com", "password123", "anything"),
    ).resolves.toMatchObject({ ok: false });

    process.env["ADMIN_SETUP_TOKEN"] = "short-token";
    await expect(
      setupFirstAdminAccount("a@b.com", "password123", "short-token"),
    ).resolves.toMatchObject({ ok: false });
    expect(adminMocks.createUser).not.toHaveBeenCalled();
  });

  it("refuses setup when provided token does not match, and allows when it matches", async () => {
    const validToken = "a".repeat(32);
    process.env["ADMIN_SETUP_TOKEN"] = validToken;

    await expect(
      setupFirstAdminAccount("a@b.com", "password123", "b".repeat(32)),
    ).resolves.toMatchObject({ ok: false });
    expect(adminMocks.createUser).not.toHaveBeenCalled();

    adminMocks.from.mockImplementation((table: string) => {
      if (table === "user_roles") {
        return {
          select: () => ({ eq: async () => ({ count: 0, error: null }) }),
          insert: async () => ({ error: null }),
        };
      }
      return { insert: async () => ({ error: null }) };
    });
    adminMocks.createUser.mockResolvedValue({ data: { user: { id: "admin-1" } }, error: null });

    await expect(setupFirstAdminAccount("a@b.com", "password123", validToken)).resolves.toEqual({
      ok: true,
    });
    expect(adminMocks.createUser).toHaveBeenCalledTimes(1);
  });

  it("promotes an existing customer account to Admin when email is already registered", async () => {
    const validToken = "a".repeat(32);
    process.env["ADMIN_SETUP_TOKEN"] = validToken;

    const upsertProfile = vi.fn().mockResolvedValue({ error: null });
    const insertRole = vi.fn().mockResolvedValue({ error: null });
    adminMocks.from.mockImplementation((table: string) => {
      if (table === "user_roles") {
        return {
          select: () => ({ eq: async () => ({ count: 0, error: null }) }),
          insert: insertRole,
        };
      }
      if (table === "profiles") {
        return { upsert: upsertProfile };
      }
      return { insert: async () => ({ error: null }) };
    });

    adminMocks.createUser.mockResolvedValue({
      data: { user: null },
      error: { message: "A user with this email address has already been registered" },
    });
    adminMocks.listUsers.mockResolvedValue({
      data: { users: [{ id: "cust-1", email: "owner@example.com" }] },
      error: null,
    });
    adminMocks.updateUserById.mockResolvedValue({ error: null });

    await expect(
      setupFirstAdminAccount("Owner@example.com", "new-password123", validToken),
    ).resolves.toEqual({ ok: true });
    expect(adminMocks.updateUserById).toHaveBeenCalledWith("cust-1", {
      password: "new-password123",
      email_confirm: true,
    });
    expect(upsertProfile).toHaveBeenCalledWith(
      { id: "cust-1", email: "owner@example.com", active: true },
      { onConflict: "id" },
    );
    expect(insertRole).toHaveBeenCalledWith({ user_id: "cust-1", role: "admin" });
  });
});

describe("A2: recordFailedLoginAttempt throttling & profile check", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not write audit_log if email is not in profiles", async () => {
    const insertAudit = vi.fn();
    adminMocks.from.mockImplementation((table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              limit: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        };
      }
      return { insert: insertAudit };
    });

    await recordFailedLoginAttempt("stranger@example.com");
    expect(insertAudit).not.toHaveBeenCalled();
  });

  it("skips writing audit_log once 5 failed logins occurred in the last 15 minutes", async () => {
    const insertAudit = vi.fn(async () => ({ error: null }));
    let recentCount = 4;

    adminMocks.from.mockImplementation((table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              limit: () => ({
                maybeSingle: async () => ({ data: { id: "staff-1" }, error: null }),
              }),
            }),
          }),
        };
      }
      if (table === "audit_log") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                gte: async () => ({ count: recentCount, error: null }),
              }),
            }),
          }),
          insert: insertAudit,
        };
      }
      return {};
    });

    await recordFailedLoginAttempt("staff@example.com");
    expect(insertAudit).toHaveBeenCalledTimes(1);

    recentCount = 5;
    await recordFailedLoginAttempt("staff@example.com");
    expect(insertAudit).toHaveBeenCalledTimes(1);
  });
});

describe("A4: surface guards", () => {
  it("blocks /ADMIN case-insensitively on storefront and throws 404 in assertAdminSurface", () => {
    expect(checkSurfaceRequest("/ADMIN", "storefront")?.status).toBe(404);
    expect(checkSurfaceRequest("/Api/Admin/Photos", "storefront")?.status).toBe(404);
    expect(() => assertAdminSurface("storefront")).toThrow(/Not found/);
    expect(() => assertAdminSurface("admin")).not.toThrow();
  });
});

describe("A8: Content-Length pre-check and Web Crypto rollback token verification", () => {
  it("rejects oversized Content-Length before parsing formData", async () => {
    const formDataSpy = vi.fn();
    const req = {
      headers: new Headers({ "content-length": String(PHOTO_MAX_BYTES + 128 * 1024) }),
      formData: formDataSpy,
    } as unknown as Request;

    const res = await handleAdminPhotoUpload(req, {
      verifyStaff: async () => ({ ok: true, userClient: {} as never }),
    });
    expect(res.status).toBe(413);
    expect(formDataSpy).not.toHaveBeenCalled();
  });

  it("verifies HMAC rollback tokens via crypto.subtle.verify", async () => {
    process.env["CLOUDINARY_CLOUD_NAME"] = "demo-cloud";
    process.env["CLOUDINARY_API_KEY"] = "key-123";
    process.env["CLOUDINARY_API_SECRET"] = "secret123";

    const token = await createRollbackToken("products/p1/a.jpg");
    await expect(verifyRollbackToken("products/p1/a.jpg", token)).resolves.toBe(true);
    await expect(verifyRollbackToken("products/p1/other.jpg", token)).resolves.toBe(false);
    await expect(verifyRollbackToken("products/p1/a.jpg", "0.invalid")).resolves.toBe(false);
  });
});

describe("A10: setStaffAccountActive surfaces ban sync errors", () => {
  it("returns ok: false and audits ban_sync_failed when updateUserById fails", async () => {
    const auditInsert = vi.fn(async () => ({ error: null }));
    adminMocks.from.mockImplementation((table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { email: "staff@example.com", active: true },
                error: null,
              }),
            }),
          }),
          update: () => ({ eq: async () => ({ error: null }) }),
        };
      }
      if (table === "user_roles") {
        return { select: () => ({ eq: async () => ({ data: [{ role: "staff" }], error: null }) }) };
      }
      if (table === "audit_log") {
        return { insert: auditInsert };
      }
      return {};
    });
    adminMocks.updateUserById.mockResolvedValue({ error: { message: "Auth API error" } });

    const res = await setStaffAccountActive("admin-1", "staff-1", false);
    expect(res.ok).toBe(false);
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "account.deactivated",
        details: { ban_sync_failed: true },
      }),
    );
  });
});

describe("handoverAdminAccount", () => {
  it("releases the admin role, deletes profile and auth user, and rejects non-admin callers", async () => {
    const deleteRoleEq2 = vi.fn(async () => ({ error: null }));
    const deleteProfileEq = vi.fn(async () => ({ error: null }));
    let isAdmin = false;

    adminMocks.from.mockImplementation((table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { email: "user@example.com", active: true },
                error: null,
              }),
            }),
          }),
          delete: () => ({ eq: deleteProfileEq }),
        };
      }
      if (table === "user_roles") {
        return {
          select: () => ({
            eq: async () => ({
              data: [{ role: isAdmin ? "admin" : "staff" }],
              error: null,
            }),
          }),
          delete: () => ({ eq: () => ({ eq: deleteRoleEq2 }) }),
        };
      }
      return {};
    });
    adminMocks.deleteUser.mockResolvedValue({ error: null });
    adminMocks.rpc.mockResolvedValue({ error: null });

    await expect(handoverAdminAccount("staff-1")).resolves.toMatchObject({ ok: false });
    expect(adminMocks.rpc).not.toHaveBeenCalled();
    expect(deleteRoleEq2).not.toHaveBeenCalled();

    isAdmin = true;
    adminMocks.rpc.mockResolvedValueOnce({ error: { message: "missing function" } });
    await expect(handoverAdminAccount("admin-1")).resolves.toMatchObject({ ok: false });
    expect(deleteRoleEq2).not.toHaveBeenCalled();

    await expect(handoverAdminAccount("admin-1")).resolves.toEqual({ ok: true });
    expect(adminMocks.rpc).toHaveBeenCalledWith("handover_reset_audit_log");
    expect(deleteRoleEq2).toHaveBeenCalledWith("role", "admin");
    expect(deleteProfileEq).toHaveBeenCalledWith("id", "admin-1");
    expect(adminMocks.deleteUser).toHaveBeenCalledWith("admin-1");
  });
});
