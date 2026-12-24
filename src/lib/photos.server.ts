import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { PHOTO_MAX_BYTES } from "./catalog";
import {
  createExpiringDownloadUrl,
  createRollbackToken,
  destroySignedPhoto,
  uploadSignedPhoto,
  verifyRollbackToken,
} from "./cloudinary.server";
import { validatePhotoBytes } from "./photo-validation";

const SAFE_FOLDER_RE = /^(categories|products\/[A-Za-z0-9_-]{1,120})$/;

function createUserClientFromToken(token: string): SupabaseClient<Database> {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Backend is not configured");
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        apikey: key,
        Authorization: `Bearer ${token}`,
      },
    },
  });
}

export async function verifyStaffBearer(
  authHeader: string | null,
): Promise<
  | { ok: true; userClient: SupabaseClient<Database> }
  | { ok: false; status: 401 | 403; error: string }
> {
  const match = /^Bearer\s+([^\s,]+)$/i.exec(authHeader ?? "");
  const token = match?.[1];
  if (!token) return { ok: false, status: 401, error: "Sign in required" };

  const userClient = createUserClientFromToken(token);
  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) {
    return { ok: false, status: 401, error: "Sign in required" };
  }

  const { data: isStaff, error: staffError } = await userClient.rpc("is_staff");
  if (staffError || !isStaff) {
    return { ok: false, status: 403, error: "Staff access required" };
  }

  return { ok: true, userClient };
}

export type UploadDeps = {
  verifyStaff?: typeof verifyStaffBearer;
  upload?: typeof uploadSignedPhoto;
  makeRollbackToken?: typeof createRollbackToken;
};

export async function handleAdminPhotoUpload(
  request: Request,
  deps: UploadDeps = {},
): Promise<Response> {
  const verify = deps.verifyStaff ?? verifyStaffBearer;
  const auth = await verify(request.headers.get("authorization"));
  if (!auth.ok) {
    return Response.json({ error: auth.error }, { status: auth.status });
  }

  const rawContentLength = request.headers.get("content-length");
  if (rawContentLength !== null) {
    const contentLength = Number(rawContentLength);
    if (Number.isFinite(contentLength) && contentLength > PHOTO_MAX_BYTES + 64 * 1024) {
      return Response.json({ error: "Photos can be at most 5 MB." }, { status: 413 });
    }
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Invalid multipart upload." }, { status: 400 });
  }

  const folder = String(form.get("folder") ?? "").trim();
  if (!SAFE_FOLDER_RE.test(folder)) {
    return Response.json({ error: "Invalid photo folder." }, { status: 400 });
  }

  const entry = form.get("file");
  if (!entry || typeof entry === "string" || typeof entry.arrayBuffer !== "function") {
    return Response.json({ error: "Missing photo file." }, { status: 400 });
  }
  if (entry.size > PHOTO_MAX_BYTES) {
    return Response.json({ error: "Photos can be at most 5 MB." }, { status: 413 });
  }

  const bytes = new Uint8Array(await entry.arrayBuffer());
  const validated = validatePhotoBytes(bytes);
  if (!validated.ok) {
    return Response.json({ error: validated.error }, { status: validated.status });
  }

  const path = `${folder}/${crypto.randomUUID()}.${validated.ext}`;
  const upload = deps.upload ?? uploadSignedPhoto;
  await upload(path, bytes, validated.mime);

  const makeToken = deps.makeRollbackToken ?? createRollbackToken;
  const rollbackToken = await makeToken(path);

  return Response.json({ path, rollbackToken });
}

export async function getAdminExpiringPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths)].filter(
    (p) => /^[A-Za-z0-9/_.-]{1,300}$/.test(p) && !p.includes(".."),
  );
  const entries = await Promise.all(
    unique.map(async (path) => [path, await createExpiringDownloadUrl(path, 3600)] as const),
  );
  return Object.fromEntries(entries);
}

async function isPathReferenced(path: string): Promise<boolean> {
  const [images, categories] = await Promise.all([
    supabaseAdmin
      .from("product_images")
      .select("id", { count: "exact", head: true })
      .eq("storage_path", path),
    supabaseAdmin
      .from("categories")
      .select("id", { count: "exact", head: true })
      .eq("image_path", path),
  ]);
  if (images.error || categories.error) return true;
  return (images.count ?? 0) > 0 || (categories.count ?? 0) > 0;
}

async function destroyIfUnreferenced(paths: string[]) {
  for (const path of new Set(paths)) {
    if (!path) continue;
    if (await isPathReferenced(path)) continue;
    await destroySignedPhoto(path).catch((err) => console.error("Photo file removal failed", err));
  }
}

export async function deleteCategoryWithCleanup(
  userClient: SupabaseClient<Database>,
  categoryId: string,
) {
  const { data: existing, error: existingError } = await userClient
    .from("categories")
    .select("image_path")
    .eq("id", categoryId)
    .maybeSingle();
  if (existingError) throw new Error("The category could not be loaded.");

  const { error } = await userClient.from("categories").delete().eq("id", categoryId);
  if (error) {
    throw new Error(
      error.code === "23503"
        ? "Categories with products cannot be deleted."
        : "The category could not be deleted.",
    );
  }
  if (existing?.image_path) {
    await destroyIfUnreferenced([existing.image_path]);
  }
}

export async function updateCategoryImageCleanup(
  userClient: SupabaseClient<Database>,
  categoryId: string,
  previousPath: string | null,
) {
  if (!previousPath) return;
  const { data: current, error: currentError } = await userClient
    .from("categories")
    .select("image_path")
    .eq("id", categoryId)
    .maybeSingle();
  if (currentError) throw new Error("The category could not be verified.");
  if (current?.image_path !== previousPath) {
    await destroyIfUnreferenced([previousPath]);
  }
}

export async function deleteProductWithCleanup(
  userClient: SupabaseClient<Database>,
  productId: string,
) {
  const { data: images, error: imagesError } = await userClient
    .from("product_images")
    .select("storage_path")
    .eq("product_id", productId);
  if (imagesError) throw new Error("Product photos could not be loaded.");

  const paths = (images ?? []).map((row) => row.storage_path);
  const { error } = await userClient.from("products").delete().eq("id", productId);
  if (error) throw new Error("The product could not be deleted.");
  if (paths.length) await destroyIfUnreferenced(paths);
}

export async function removeProductPhotosWithCleanup(
  userClient: SupabaseClient<Database>,
  productId: string,
  imageIds: string[],
) {
  if (!imageIds.length) return;
  const { data: rows, error: rowsError } = await userClient
    .from("product_images")
    .select("id, storage_path")
    .eq("product_id", productId)
    .in("id", imageIds);
  if (rowsError) throw new Error("Product photos could not be loaded.");

  const paths = (rows ?? []).map((row) => row.storage_path);
  const { error } = await userClient
    .from("product_images")
    .delete()
    .eq("product_id", productId)
    .in("id", imageIds);
  if (error) throw new Error("A photo could not be removed.");
  if (paths.length) await destroyIfUnreferenced(paths);
}

export async function rollbackUploadedPhoto(path: string, rollbackToken: string) {
  const valid = await verifyRollbackToken(path, rollbackToken);
  if (!valid) throw new Error("Invalid rollback token");
  await destroyIfUnreferenced([path]);
}
