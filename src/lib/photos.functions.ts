import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdminSurface } from "./app-surface";

async function assertStaff(supabase: {
  rpc: (fn: "is_staff") => PromiseLike<{ data: boolean | null }>;
}) {
  assertAdminSurface();
  const { data: isStaff } = await supabase.rpc("is_staff");
  if (!isStaff) throw new Error("Staff access required.");
}

export const getAdminPhotoUrls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ paths: z.array(z.string().min(1).max(300)).max(500) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.supabase);
    const { getAdminExpiringPhotoUrls } = await import("./photos.server");
    return getAdminExpiringPhotoUrls(data.paths);
  });

export const deleteCategoryServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ categoryId: z.string().min(1).max(120) }).parse(data))
  .handler(async ({ data, context }) => {
    await assertStaff(context.supabase);
    const { deleteCategoryWithCleanup } = await import("./photos.server");
    await deleteCategoryWithCleanup(context.supabase, data.categoryId);
    return { ok: true as const };
  });

export const cleanupOldCategoryImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({ categoryId: z.string().min(1).max(120), previousPath: z.string().min(1).max(300) })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.supabase);
    const { updateCategoryImageCleanup } = await import("./photos.server");
    await updateCategoryImageCleanup(context.supabase, data.categoryId, data.previousPath);
    return { ok: true as const };
  });

export const deleteProductServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ productId: z.string().min(1).max(120) }).parse(data))
  .handler(async ({ data, context }) => {
    await assertStaff(context.supabase);
    const { deleteProductWithCleanup } = await import("./photos.server");
    await deleteProductWithCleanup(context.supabase, data.productId);
    return { ok: true as const };
  });

export const removeProductPhotosServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        productId: z.string().min(1).max(120),
        imageIds: z.array(z.string().uuid()).max(50),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.supabase);
    const { removeProductPhotosWithCleanup } = await import("./photos.server");
    await removeProductPhotosWithCleanup(context.supabase, data.productId, data.imageIds);
    return { ok: true as const };
  });

export const rollbackPhotoUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({ path: z.string().min(1).max(300), rollbackToken: z.string().min(1).max(300) })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.supabase);
    const { rollbackUploadedPhoto } = await import("./photos.server");
    await rollbackUploadedPhoto(data.path, data.rollbackToken);
    return { ok: true as const };
  });
