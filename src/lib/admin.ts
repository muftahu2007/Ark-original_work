import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

import { photoProblem, slugify } from "./catalog";
import { buildCatalog, CATEGORY_COLUMNS, fetchAllPages, IMAGE_COLUMNS } from "./catalog-map";
import { makeThumbnail, stripPhotoMetadata } from "./photos";
import {
  cleanupOldCategoryImage,
  deleteCategoryServer,
  deleteProductServer,
  getAdminPhotoUrls,
  removeProductPhotosServer,
  rollbackPhotoUpload,
} from "./photos.functions";
import type { BusinessSettings, Catalog, Category, Product, ProductPhoto } from "./store";

export type StaffRole = "admin" | "staff";
export type StaffAccess =
  | { state: "signed-out" }
  | { state: "denied"; reason: string }
  | { state: "ready"; userId: string; email: string; role: StaffRole };

/** Who is signed in and what they may do. The database enforces the same rules on every request. */
export async function fetchStaffAccess(): Promise<StaffAccess> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return { state: "signed-out" };
  const userId = data.user.id;
  const [profile, roles] = await Promise.all([
    supabase.from("profiles").select("email, active").eq("id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId),
  ]);
  if (profile.error || roles.error)
    return { state: "denied", reason: "Your access could not be checked. Please try again." };
  if (!profile.data || !profile.data.active)
    return {
      state: "denied",
      reason: "This account has been deactivated. Ask the Admin for access.",
    };
  const roleNames = (roles.data ?? []).map((row) => row.role);
  const role: StaffRole | null = roleNames.includes("admin")
    ? "admin"
    : roleNames.includes("staff")
      ? "staff"
      : null;
  if (!role) return { state: "denied", reason: "This account has no access to the dashboard." };
  return { state: "ready", userId, email: profile.data.email, role };
}

export const staffAccessQuery = queryOptions({
  queryKey: ["staff-access"],
  queryFn: fetchStaffAccess,
  staleTime: 60_000,
});

export const ADMIN_PHOTO_URL_BATCH_SIZE = 500;

export async function fetchAdminPhotoUrlMap(
  paths: string[],
  fetchBatch: (batch: string[]) => Promise<Record<string, string>> = (batch) =>
    getAdminPhotoUrls({ data: { paths: batch } }),
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  const unique = [...new Set(paths)];
  for (let i = 0; i < unique.length; i += ADMIN_PHOTO_URL_BATCH_SIZE) {
    const batch = unique.slice(i, i + ADMIN_PHOTO_URL_BATCH_SIZE);
    const signed = await fetchBatch(batch);
    for (const [path, signedUrl] of Object.entries(signed)) {
      if (signedUrl) urls.set(path, signedUrl);
    }
  }
  return urls;
}

/** Everything staff can see, hidden items included, with short-lived private photo links. */
export async function fetchAdminCatalog(): Promise<Catalog> {
  const [categories, products, images, settings] = await Promise.all([
    fetchAllPages((from, to) =>
      supabase
        .from("categories")
        .select(CATEGORY_COLUMNS)
        .order("sort_order")
        .order("id")
        .range(from, to),
    ),
    fetchAllPages((from, to) =>
      supabase
        .from("products")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    fetchAllPages((from, to) =>
      supabase
        .from("product_images")
        .select(IMAGE_COLUMNS)
        .order("sort_order")
        .order("id")
        .range(from, to),
    ),
    supabase.from("site_settings").select("*").maybeSingle(),
  ]);
  if (settings.error) throw new Error(settings.error.message);
  const paths = [
    ...images.map((row) => row.storage_path),
    ...categories.flatMap((row) => (row.image_path ? [row.image_path] : [])),
  ];
  const urls = await fetchAdminPhotoUrlMap(paths);
  return buildCatalog(
    { categories, products, images, settings: settings.data },
    (path) => urls.get(path) ?? "",
  );
}

export const adminCatalogQuery = queryOptions({
  queryKey: ["admin-catalog"],
  queryFn: fetchAdminCatalog,
  staleTime: 5 * 60_000,
});

function fail(message: string, error: { message: string } | null): never {
  console.error(message, error);
  throw new Error(message);
}

async function uploadPhoto(folder: string, file: File) {
  const problem = photoProblem(file);
  if (problem) throw new Error(problem);
  const sanitized = await stripPhotoMetadata(file);
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error("Sign in again to upload photos.");

  const form = new FormData();
  form.append("folder", folder);
  form.append("file", sanitized);

  const res = await fetch("/api/admin/photos", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    fail(payload?.error || "A photo could not be uploaded. Use JPEG, PNG or WebP up to 5 MB.", {
      message: payload?.error ?? `HTTP ${res.status}`,
    });
  }
  const { path, rollbackToken } = (await res.json()) as { path: string; rollbackToken: string };
  return { path, rollbackToken, thumbnail: await makeThumbnail(sanitized) };
}

export interface CategoryDraft {
  id: string;
  name: string;
  description: string;
  hidden: boolean;
  fields: Category["fields"];
  imagePath: string | null;
  /** A newly chosen photo, replacing the current one. */
  newImage: File | null;
}

export async function saveCategory(
  draft: CategoryDraft,
  existing: Category | undefined,
  nextSortOrder: number,
) {
  const trimmedFields = draft.fields
    .map((field) => ({ ...field, label: field.label.trim() }))
    .filter((field) => field.label);
  const seenLabels = new Set<string>();
  for (const field of trimmedFields) {
    const lower = field.label.toLowerCase();
    if (seenLabels.has(lower)) {
      throw new Error(`Duplicate custom detail name: “${field.label}”.`);
    }
    seenLabels.add(lower);
  }

  const slug = slugify(draft.name) || "category";
  let imagePath = draft.imagePath;
  let rollbackToken: string | undefined;
  let thumbnail: string | null | undefined;
  if (draft.newImage) {
    const uploaded = await uploadPhoto("categories", draft.newImage);
    imagePath = uploaded.path;
    rollbackToken = uploaded.rollbackToken;
    thumbnail = uploaded.thumbnail;
  } else if (!imagePath) {
    thumbnail = null;
  }
  const values = {
    slug,
    name: draft.name.trim(),
    description: draft.description,
    hidden: draft.hidden,
    fields: trimmedFields as unknown as Json[],
    image_path: imagePath,
    ...(thumbnail !== undefined ? { image_thumbnail: thumbnail } : {}),
  };
  const result = existing
    ? await supabase.from("categories").update(values).eq("id", existing.id)
    : await supabase.from("categories").insert({ ...values, sort_order: nextSortOrder });
  if (result.error) {
    if (draft.newImage && imagePath && rollbackToken) {
      await rollbackPhotoUpload({ data: { path: imagePath, rollbackToken } }).catch(
        () => undefined,
      );
    }
    fail(
      result.error.code === "23505"
        ? "Another category already uses this name."
        : "The category could not be saved.",
      result.error,
    );
  }

  if (existing) {
    const renames = trimmedFields.flatMap((nextField) => {
      const prev = existing.fields.find((oldField) => oldField.id === nextField.id);
      if (!prev || prev.label === nextField.label) return [];
      return [{ from: prev.label, to: nextField.label }];
    });
    if (renames.length > 0) {
      const { data: categoryProducts, error: loadErr } = await supabase
        .from("products")
        .select("id, details")
        .eq("category_id", existing.id);
      if (loadErr)
        fail("Category saved, but existing product details could not be updated.", loadErr);
      for (const row of categoryProducts ?? []) {
        const currentDetails = (
          row.details && typeof row.details === "object" && !Array.isArray(row.details)
            ? { ...row.details }
            : {}
        ) as Record<string, Json>;
        let changed = false;
        for (const { from, to } of renames) {
          if (Object.prototype.hasOwnProperty.call(currentDetails, from)) {
            if (
              !Object.prototype.hasOwnProperty.call(currentDetails, to) ||
              currentDetails[to] === ""
            ) {
              currentDetails[to] = currentDetails[from] ?? "";
            }
            delete currentDetails[from];
            changed = true;
          }
        }
        if (changed) {
          const { error: updateErr } = await supabase
            .from("products")
            .update({ details: currentDetails })
            .eq("id", row.id);
          if (updateErr)
            fail("Category saved, but a product's renamed field could not be updated.", updateErr);
        }
      }
    }
  }

  if (existing?.imagePath && existing.imagePath !== imagePath) {
    await cleanupOldCategoryImage({
      data: { categoryId: existing.id, previousPath: existing.imagePath },
    }).catch(() => undefined);
  }
}

export async function deleteCategory(category: Category) {
  await deleteCategoryServer({ data: { categoryId: category.id } });
}

export async function reorderCategories(orderedIds: string[]) {
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase.from("categories").update({ sort_order: index }).eq("id", id),
    ),
  );
  const failed = results.find((result) => result.error);
  if (failed?.error) fail("The category order could not be saved.", failed.error);
}

/** A photo in the product editor: either already saved, or a new file waiting to upload. */
export interface EditorPhoto {
  key: string;
  saved: ProductPhoto | null;
  file: File | null;
  preview: string;
}

export interface ProductDraft {
  categoryId: string;
  name: string;
  description: string;
  price: number | null;
  status: Product["status"];
  details: Record<string, string>;
  featured: boolean;
}

export interface SaveProductCallbacks {
  productId?: string;
  isPersisted?: boolean;
  onProductPersisted?: (id: string) => void;
  onPhotoSaved?: (key: string, saved: ProductPhoto) => void;
}

export async function saveProduct(
  draft: ProductDraft,
  photos: EditorPhoto[],
  mainKey: string,
  existing: Product | undefined,
  callbacks: SaveProductCallbacks = {},
) {
  const values = {
    category_id: draft.categoryId,
    name: draft.name.trim(),
    description: draft.description,
    price: draft.price,
    status: draft.status,
    details: draft.details,
    featured: draft.featured,
  };
  const id =
    existing?.id ??
    callbacks.productId ??
    `${slugify(draft.name) || "product"}-${Date.now().toString(36)}`;
  const isUpdate = Boolean(existing || callbacks.isPersisted);
  const saved = isUpdate
    ? await supabase.from("products").update(values).eq("id", id)
    : await supabase.from("products").insert({ ...values, id });
  if (saved.error) fail("The product could not be saved.", saved.error);
  callbacks.onProductPersisted?.(id);

  // Upload and insert new photos BEFORE deleting removed ones so a failure never leaves the product with fewer photos.
  const main = photos.find((photo) => photo.key === mainKey) ?? photos[0];
  for (const [index, photo] of photos.entries()) {
    const isMain = photo.key === main?.key;
    if (photo.saved) {
      const { error } = await supabase
        .from("product_images")
        .update({ sort_order: index, is_main: isMain })
        .eq("id", photo.saved.id);
      if (error) fail("The photo order could not be saved.", error);
    } else if (photo.file) {
      const uploaded = await uploadPhoto(`products/${id}`, photo.file);
      const { data: inserted, error } = await supabase
        .from("product_images")
        .insert({
          product_id: id,
          storage_path: uploaded.path,
          thumbnail: uploaded.thumbnail,
          sort_order: index,
          is_main: isMain,
        })
        .select("id")
        .single();
      if (error || !inserted) {
        await rollbackPhotoUpload({
          data: { path: uploaded.path, rollbackToken: uploaded.rollbackToken },
        }).catch(() => undefined);
        fail("A photo could not be saved.", error);
      }
      callbacks.onPhotoSaved?.(photo.key, {
        id: inserted.id,
        path: uploaded.path,
        url: photo.preview,
        isMain,
      });
    }
  }

  const keptIds = new Set(photos.flatMap((photo) => (photo.saved ? [photo.saved.id] : [])));
  const removed = (existing?.photos ?? []).filter((photo) => !keptIds.has(photo.id));
  if (removed.length) {
    await removeProductPhotosServer({
      data: { productId: id, imageIds: removed.map((photo) => photo.id) },
    });
  }
}

export async function deleteProduct(product: Product) {
  await deleteProductServer({ data: { productId: product.id } });
}

export async function saveSettings(settings: BusinessSettings) {
  const { error } = await supabase
    .from("site_settings")
    .update({
      business_name: settings.businessName.trim(),
      description: settings.description,
      whatsapp_number: settings.whatsappNumber.replace(/\D/g, ""),
      enquiry_greeting: settings.enquiryGreeting,
      chat_greeting: settings.chatGreeting,
      address: settings.address,
      email: settings.email.trim(),
      homepage_banner: settings.homepageBanner,
    })
    .eq("id", true);
  if (error) fail("Settings could not be saved. Only the Admin can change them.", error);
}

export interface AccountRow {
  id: string;
  email: string;
  active: boolean;
  role: StaffRole;
}

export async function fetchAccounts(): Promise<AccountRow[]> {
  const [profiles, roles] = await Promise.all([
    supabase.from("profiles").select("id, email, active, created_at").order("created_at"),
    supabase.from("user_roles").select("user_id, role"),
  ]);
  if (profiles.error || roles.error) throw new Error("Accounts could not be loaded.");
  const admins = new Set(
    (roles.data ?? []).filter((row) => row.role === "admin").map((row) => row.user_id),
  );
  return (profiles.data ?? []).map((row) => ({
    id: row.id,
    email: row.email,
    active: row.active,
    role: admins.has(row.id) ? "admin" : "staff",
  }));
}

export const AUDIT_PAGE_SIZE = 25;
export const AUDIT_GROUPS = [
  { id: "all", label: "All activity", prefix: "" },
  { id: "logins", label: "Logins", prefix: "auth.login" },
  { id: "failed", label: "Failed logins", prefix: "auth.login_failed" },
  { id: "products", label: "Products", prefix: "product." },
  { id: "categories", label: "Categories", prefix: "category." },
  { id: "photos", label: "Photos", prefix: "photo." },
  { id: "settings", label: "Settings", prefix: "settings." },
  { id: "accounts", label: "Accounts", prefix: "account." },
] as const;

export interface AuditFilters {
  group: string;
  user: string;
  from: string;
  to: string;
  page: number;
}

export async function fetchAuditLog(filters: AuditFilters) {
  let query = supabase
    .from("audit_log")
    .select("id, created_at, actor_email, action, entity_type, entity_label, details, thumbnail", {
      count: "exact",
    })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  const group = AUDIT_GROUPS.find((item) => item.id === filters.group);
  if (group?.id === "logins") query = query.eq("action", "auth.login");
  else if (group?.id === "failed") query = query.eq("action", "auth.login_failed");
  else if (group && group.prefix) query = query.like("action", `${group.prefix}%`);
  if (filters.user) query = query.eq("actor_email", filters.user);
  if (filters.from)
    query = query.gte("created_at", new Date(`${filters.from}T00:00:00`).toISOString());
  if (filters.to)
    query = query.lte("created_at", new Date(`${filters.to}T23:59:59.999`).toISOString());
  const start = (filters.page - 1) * AUDIT_PAGE_SIZE;
  const { data, error, count } = await query.range(start, start + AUDIT_PAGE_SIZE - 1);
  if (error) throw new Error("The audit log could not be loaded.");
  return { entries: data ?? [], total: count ?? 0 };
}
