import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdminSurface } from "./app-surface";

const email = z.string().trim().toLowerCase().email().max(200);
const password = z.string().min(8).max(72);
const setupToken = z.string().min(1).max(256);
const credentials = z.object({ email, password });
const setupCredentials = z.object({ email, password, setupToken });

const notAdmin = { ok: false as const, error: "Only the Admin can manage accounts." };

// Public on purpose: it only works while the shop has no Admin yet and ADMIN_SETUP_TOKEN matches.
export const setupFirstAdmin = createServerFn({ method: "POST" })
  .inputValidator((data) => setupCredentials.parse(data))
  .handler(async ({ data }) => {
    assertAdminSurface();
    const { setupFirstAdminAccount } = await import("./accounts.server");
    return setupFirstAdminAccount(data.email, data.password, data.setupToken);
  });

// Public on purpose: a failed sign-in has no signed-in user. It only appends a log entry for known staff emails.
export const recordFailedLogin = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z.object({ email: z.string().trim().toLowerCase().max(200) }).parse(data),
  )
  .handler(async ({ data }) => {
    assertAdminSurface();
    const { recordFailedLoginAttempt } = await import("./accounts.server");
    await recordFailedLoginAttempt(data.email);
    return { ok: true as const };
  });

export const createStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => credentials.parse(data))
  .handler(async ({ data, context }) => {
    assertAdminSurface();
    const { createStaffAccount } = await import("./accounts.server");
    const { data: isAdmin } = await context.supabase.rpc("is_admin");
    if (!isAdmin) return notAdmin;
    return createStaffAccount(context.userId, data.email, data.password);
  });

export const setStaffActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ userId: z.string().uuid(), active: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    assertAdminSurface();
    const { setStaffAccountActive } = await import("./accounts.server");
    const { data: isAdmin } = await context.supabase.rpc("is_admin");
    if (!isAdmin) return notAdmin;
    return setStaffAccountActive(context.userId, data.userId, data.active);
  });

export const setStaffPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ userId: z.string().uuid(), password }).parse(data))
  .handler(async ({ data, context }) => {
    assertAdminSurface();
    const { setStaffAccountPassword } = await import("./accounts.server");
    const { data: isAdmin } = await context.supabase.rpc("is_admin");
    if (!isAdmin) return notAdmin;
    return setStaffAccountPassword(context.userId, data.userId, data.password);
  });

export const handoverAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ confirmText: z.literal("HAND OVER") }).parse(data))
  .handler(async ({ context }) => {
    assertAdminSurface();
    const { handoverAdminAccount } = await import("./accounts.server");
    const { data: isAdmin } = await context.supabase.rpc("is_admin");
    if (!isAdmin) return notAdmin;
    return handoverAdminAccount(context.userId);
  });
