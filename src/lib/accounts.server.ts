import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type AccountResult = { ok: true } | { ok: false; error: string };

type Actor = { id: string | null; email: string | null };

async function audit(
  actor: Actor,
  action: string,
  entityId: string | null,
  label: string,
  details: Record<string, string | boolean> = {},
) {
  const { error } = await supabaseAdmin.from("audit_log").insert({
    actor_id: actor.id,
    actor_email: actor.email,
    action,
    entity_type: "account",
    entity_id: entityId,
    entity_label: label,
    details,
  });
  if (error) console.error("Audit write failed", error);
}

function friendlyAuthError(message: string) {
  const lower = message.toLowerCase();
  if (lower.includes("already") && lower.includes("registered"))
    return "An account with this email already exists.";
  if (lower.includes("weak") || lower.includes("pwned") || lower.includes("password"))
    return "Choose a stronger password: at least 8 characters, and not one found in known data leaks.";
  return "The account could not be saved. Check the email address and try again.";
}

async function emailOf(userId: string) {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("email")
    .eq("id", userId)
    .maybeSingle();
  return data?.email ?? null;
}

function isAlreadyRegisteredError(message: string) {
  const lower = message.toLowerCase();
  return lower.includes("already") && lower.includes("registered");
}

async function findAuthUserByEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  for (let page = 1; page <= 25; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) return null;
    const match = data.users.find((u) => u.email?.toLowerCase() === normalized);
    if (match) return match;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function promoteExistingUserToAdmin(
  email: string,
  password: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const normalized = email.trim().toLowerCase();
  const existing = await findAuthUserByEmail(normalized);
  if (!existing) return { ok: false, error: "An account with this email already exists." };

  const updated = await supabaseAdmin.auth.admin.updateUserById(existing.id, {
    password,
    email_confirm: true,
  });
  if (updated.error) return { ok: false, error: friendlyAuthError(updated.error.message) };

  const profile = await supabaseAdmin
    .from("profiles")
    .upsert({ id: existing.id, email: normalized, active: true }, { onConflict: "id" });
  const roleRow = profile.error
    ? profile
    : await supabaseAdmin.from("user_roles").insert({ user_id: existing.id, role: "admin" });
  if (roleRow.error) {
    console.error("Existing user admin promotion failed", roleRow.error);
    return { ok: false, error: "Setup is already complete. Please sign in." };
  }
  return { ok: true, id: existing.id };
}

async function createAccount(
  email: string,
  password: string,
  role: "admin" | "staff",
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const normalized = email.trim().toLowerCase();
  const created = await supabaseAdmin.auth.admin.createUser({
    email: normalized,
    password,
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    if (role === "admin" && isAlreadyRegisteredError(created.error?.message ?? "")) {
      return promoteExistingUserToAdmin(normalized, password);
    }
    return { ok: false, error: friendlyAuthError(created.error?.message ?? "") };
  }
  const id = created.data.user.id;
  const profile = await supabaseAdmin
    .from("profiles")
    .insert({ id, email: normalized, active: true });
  const roleRow = profile.error
    ? profile
    : await supabaseAdmin.from("user_roles").insert({ user_id: id, role });
  if (roleRow.error) {
    console.error("Account setup failed", roleRow.error);
    await supabaseAdmin.auth.admin.deleteUser(id);
    return {
      ok: false,
      error:
        role === "admin"
          ? "Setup is already complete. Please sign in."
          : "The account could not be created.",
    };
  }
  return { ok: true, id };
}

const MIN_SETUP_TOKEN_LENGTH = 32;
const FAILED_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const FAILED_LOGIN_CAP = 5;

async function constantTimeEqualSha256(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i]! ^ bytesB[i]!;
  }
  return diff === 0;
}

export async function verifyAdminSetupToken(provided: string): Promise<boolean> {
  const expected = process.env["ADMIN_SETUP_TOKEN"] ?? "";
  if (expected.length < MIN_SETUP_TOKEN_LENGTH || !provided) return false;
  return constantTimeEqualSha256(provided, expected);
}

/** Creates the one Admin account. Works only while no Admin exists and a valid ADMIN_SETUP_TOKEN is supplied. */
export async function setupFirstAdminAccount(
  email: string,
  password: string,
  setupToken: string,
): Promise<AccountResult> {
  if (!(await verifyAdminSetupToken(setupToken))) {
    return { ok: false, error: "Invalid or unavailable setup code." };
  }
  const existing = await supabaseAdmin
    .from("user_roles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin");
  if (existing.error)
    return { ok: false, error: "Setup is unavailable right now. Please try again." };
  if ((existing.count ?? 0) > 0)
    return { ok: false, error: "Setup is already complete. Please sign in." };
  const created = await createAccount(email, password, "admin");
  if (!created.ok) return created;
  await audit({ id: created.id, email }, "account.created", created.id, email, { role: "admin" });
  return { ok: true };
}

export async function recordFailedLoginAttempt(email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;

  const profile = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("email", normalized)
    .limit(1)
    .maybeSingle();
  if (profile.error || !profile.data) return;

  const cutoff = new Date(Date.now() - FAILED_LOGIN_WINDOW_MS).toISOString();
  const recent = await supabaseAdmin
    .from("audit_log")
    .select("id", { count: "exact", head: true })
    .eq("action", "auth.login_failed")
    .eq("actor_email", normalized)
    .gte("created_at", cutoff);
  if (recent.error || (recent.count ?? 0) >= FAILED_LOGIN_CAP) return;

  await audit({ id: null, email: normalized }, "auth.login_failed", null, normalized);
}

export async function createStaffAccount(
  adminId: string,
  email: string,
  password: string,
): Promise<AccountResult> {
  const created = await createAccount(email, password, "staff");
  if (!created.ok) return created;
  await audit(
    { id: adminId, email: await emailOf(adminId) },
    "account.created",
    created.id,
    email,
    { role: "staff" },
  );
  return { ok: true };
}

async function staffTarget(userId: string) {
  const [profile, roles] = await Promise.all([
    supabaseAdmin.from("profiles").select("email, active").eq("id", userId).maybeSingle(),
    supabaseAdmin.from("user_roles").select("role").eq("user_id", userId),
  ]);
  if (profile.error || roles.error || !profile.data) return null;
  return {
    email: profile.data.email,
    active: profile.data.active,
    isAdmin: (roles.data ?? []).some((row) => row.role === "admin"),
  };
}

export async function setStaffAccountActive(
  adminId: string,
  userId: string,
  active: boolean,
): Promise<AccountResult> {
  const target = await staffTarget(userId);
  if (!target) return { ok: false, error: "Account not found." };
  if (target.isAdmin) return { ok: false, error: "The Admin account cannot be deactivated." };
  const updated = await supabaseAdmin.from("profiles").update({ active }).eq("id", userId);
  if (updated.error) return { ok: false, error: "The account could not be updated." };
  // Also blocks (or restores) sign-in itself, so an open session cannot be refreshed.
  const banned = await supabaseAdmin.auth.admin.updateUserById(userId, {
    ban_duration: active ? "none" : "876000h",
  });
  if (banned.error) {
    console.error("Sign-in block failed", banned.error);
    await audit(
      { id: adminId, email: await emailOf(adminId) },
      active ? "account.activated" : "account.deactivated",
      userId,
      target.email,
      { ban_sync_failed: true },
    );
    return {
      ok: false,
      error: active
        ? "Account was marked active, but sign-in could not be restored. Please try again."
        : "Account was deactivated, but active sign-in sessions could not be blocked. Please try again.",
    };
  }
  await audit(
    { id: adminId, email: await emailOf(adminId) },
    active ? "account.activated" : "account.deactivated",
    userId,
    target.email,
  );
  return { ok: true };
}

export async function setStaffAccountPassword(
  adminId: string,
  userId: string,
  password: string,
): Promise<AccountResult> {
  const target = await staffTarget(userId);
  if (!target) return { ok: false, error: "Account not found." };
  if (target.isAdmin) return { ok: false, error: "Change the Admin password from “My password”." };
  const updated = await supabaseAdmin.auth.admin.updateUserById(userId, { password });
  if (updated.error) return { ok: false, error: friendlyAuthError(updated.error.message) };
  await audit(
    { id: adminId, email: await emailOf(adminId) },
    "account.password_changed",
    userId,
    target.email,
  );
  return { ok: true };
}

/**
 * Releases the current Admin role and deletes the current Admin account so a new owner
 * can claim the single Admin slot on the next visit to `/admin` (using ADMIN_SETUP_TOKEN).
 */
export async function handoverAdminAccount(adminId: string): Promise<AccountResult> {
  const target = await staffTarget(adminId);
  if (!target || !target.isAdmin) {
    return { ok: false, error: "Only the current Admin can hand over Admin access." };
  }

  const auditReset = await supabaseAdmin.rpc("handover_reset_audit_log");
  if (auditReset.error) {
    console.error("Audit log reset failed during handover", auditReset.error);
    return {
      ok: false,
      error:
        "Could not clear the audit log automatically. Run docs/handover-reset-audit.sql once in the Supabase SQL Editor, then try again.",
    };
  }

  const roleDel = await supabaseAdmin
    .from("user_roles")
    .delete()
    .eq("user_id", adminId)
    .eq("role", "admin");
  if (roleDel.error) {
    return { ok: false, error: "Could not release the Admin role. Please try again." };
  }

  const profileDel = await supabaseAdmin.from("profiles").delete().eq("id", adminId);
  if (profileDel.error) {
    console.error("Admin profile cleanup failed during handover", profileDel.error);
  }

  const userDel = await supabaseAdmin.auth.admin.deleteUser(adminId);
  if (userDel.error) {
    console.error("Admin auth user deletion failed during handover", userDel.error);
  }

  return { ok: true };
}
