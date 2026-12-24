import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

import { buildCatalog, CATEGORY_COLUMNS, fetchAllPages, IMAGE_COLUMNS } from "./catalog-map";
import { fetchCloudinaryAuthenticatedPhoto } from "./cloudinary.server";
import { publicPhotoUrl } from "./photos";

/** Signed-out client: it can only read what a visitor may see. */
export function createPublicClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Backend is not configured");
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`)
          headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

export async function fetchPublicCatalog() {
  const supabase = createPublicClient();
  try {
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
      supabase.rpc("public_site_settings"),
    ]);
    if (settings.error) throw new Error(settings.error.message);
    return buildCatalog(
      { categories, products, images, settings: settings.data?.[0] ?? null },
      publicPhotoUrl,
    );
  } catch (error) {
    console.error("Catalogue read failed", error);
    throw new Error("The catalogue could not be loaded");
  }
}

/**
 * A shop photo for a visitor, or null. The signed-out client decides whether the photo belongs
 * to an item visitors may see; only then is the file fetched from Cloudinary on the server.
 */
export async function fetchPublicPhoto(path: string): Promise<Response | null> {
  const supabase = createPublicClient();
  const [image, category] = await Promise.all([
    supabase.from("product_images").select("id").eq("storage_path", path).limit(1),
    supabase.from("categories").select("id").eq("image_path", path).limit(1),
  ]);
  if (image.error || category.error) return null;
  if ((image.data ?? []).length === 0 && (category.data ?? []).length === 0) return null;
  return fetchCloudinaryAuthenticatedPhoto(path);
}
