import type { Tables } from "@/integrations/supabase/types";

import type {
  BusinessSettings,
  Catalog,
  Category,
  CategoryField,
  Product,
  ProductStatus,
} from "./store";

export type ImageRow = Pick<
  Tables<"product_images">,
  "id" | "product_id" | "storage_path" | "sort_order" | "is_main"
>;
export type SettingsRow = Pick<
  Tables<"site_settings">,
  | "business_name"
  | "description"
  | "whatsapp_number"
  | "enquiry_greeting"
  | "chat_greeting"
  | "address"
  | "email"
  | "homepage_banner"
>;
export type CategoryRow = Omit<Tables<"categories">, "image_thumbnail" | "created_at">;

export const CATEGORY_COLUMNS =
  "id, slug, name, description, image_path, hidden, sort_order, fields";
export const IMAGE_COLUMNS = "id, product_id, storage_path, sort_order, is_main";
export const SUPABASE_PAGE_SIZE = 1000;

/**
 * Pages through a Supabase query using `.range()` until an empty page is returned,
 * advancing by the number of rows actually received so >1000 rows are never truncated.
 */
export async function fetchAllPages<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = SUPABASE_PAGE_SIZE,
): Promise<T[]> {
  const all: T[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await fetchPage(offset, offset + pageSize - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    if (rows.length === 0) break;
    all.push(...rows);
    offset += rows.length;
  }
  return all;
}

export const emptySettings: BusinessSettings = {
  businessName: "",
  description: "",
  whatsappNumber: "",
  enquiryGreeting: "",
  chatGreeting: "",
  address: "",
  email: "",
  homepageBanner: "",
};

function toFields(value: unknown): CategoryField[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const field = item as Partial<CategoryField>;
    if (typeof field.id !== "string" || typeof field.label !== "string") return [];
    const type = field.type === "number" || field.type === "choice" ? field.type : "text";
    return [
      {
        id: field.id,
        label: field.label,
        type,
        required: Boolean(field.required),
        options: Array.isArray(field.options) ? field.options.map(String) : [],
      },
    ];
  });
}

function toDetails(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
      key,
      String(entry ?? ""),
    ]),
  );
}

export function buildCatalog(
  rows: {
    categories: CategoryRow[];
    products: Tables<"products">[];
    images: ImageRow[];
    settings: SettingsRow | null;
  },
  urlFor: (path: string) => string,
): Catalog {
  const categories: Category[] = rows.categories
    .map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      image: row.image_path ? urlFor(row.image_path) : "",
      imagePath: row.image_path,
      hidden: row.hidden,
      sortOrder: row.sort_order,
      fields: toFields(row.fields),
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const imagesByProduct = new Map<string, ImageRow[]>();
  for (const image of rows.images) {
    const list = imagesByProduct.get(image.product_id) ?? [];
    list.push(image);
    imagesByProduct.set(image.product_id, list);
  }

  const products: Product[] = rows.products
    .map((row) => {
      const photos = (imagesByProduct.get(row.id) ?? [])
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((image) => ({
          id: image.id,
          path: image.storage_path,
          url: urlFor(image.storage_path),
          isMain: image.is_main,
        }));
      const main = photos.find((photo) => photo.isMain) ?? photos[0];
      return {
        id: row.id,
        categoryId: row.category_id,
        name: row.name,
        description: row.description,
        price: row.price === null ? null : Number(row.price),
        status: row.status as ProductStatus,
        images: photos.map((photo) => photo.url),
        mainImage: main?.url ?? "",
        photos,
        details: toDetails(row.details),
        createdAt: new Date(row.created_at).getTime(),
        featured: row.featured,
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);

  const s = rows.settings;
  const settings: BusinessSettings = s
    ? {
        businessName: s.business_name,
        description: s.description,
        whatsappNumber: s.whatsapp_number,
        enquiryGreeting: s.enquiry_greeting,
        chatGreeting: s.chat_greeting,
        address: s.address,
        email: s.email,
        homepageBanner: s.homepage_banner,
      }
    : emptySettings;

  return { categories, products, settings };
}
