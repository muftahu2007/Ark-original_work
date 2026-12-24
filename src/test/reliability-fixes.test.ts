import { describe, expect, it, vi } from "vitest";

import { fetchAdminPhotoUrlMap, saveProduct } from "@/lib/admin";
import { fetchAllPages } from "@/lib/catalog-map";

const supabaseMocks = vi.hoisted(() => ({
  productInsert: vi.fn(),
  productUpdate: vi.fn(),
  imageInsert: vi.fn(),
  imageUpdate: vi.fn(),
  removePhotosServer: vi.fn(),
  getSession: vi.fn(async () => ({ data: { session: { access_token: "tok" } } })),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: supabaseMocks.getSession },
    from: (table: string) => {
      if (table === "products") {
        return {
          insert: supabaseMocks.productInsert,
          update: () => ({ eq: supabaseMocks.productUpdate }),
        };
      }
      if (table === "product_images") {
        return {
          insert: () => ({ select: () => ({ single: supabaseMocks.imageInsert }) }),
          update: () => ({ eq: supabaseMocks.imageUpdate }),
        };
      }
      return {};
    },
  },
}));

vi.mock("@/lib/photos.functions", () => ({
  getAdminPhotoUrls: vi.fn(),
  cleanupOldCategoryImage: vi.fn(),
  deleteCategoryServer: vi.fn(),
  deleteProductServer: vi.fn(),
  removeProductPhotosServer: (...args: unknown[]) => supabaseMocks.removePhotosServer(...args),
  rollbackPhotoUpload: vi.fn(),
}));

describe("B1: fetchAdminPhotoUrlMap batches >500 paths", () => {
  it("splits 1200 unique paths into batches of <=500 and merges results", async () => {
    const paths = Array.from({ length: 1200 }, (_, i) => `products/p/${i}.jpg`);
    const batchSizes: number[] = [];

    const urls = await fetchAdminPhotoUrlMap(paths, async (batch) => {
      batchSizes.push(batch.length);
      return Object.fromEntries(batch.map((p) => [p, `https://cdn/${p}`]));
    });

    expect(batchSizes).toEqual([500, 500, 200]);
    expect(urls.size).toBe(1200);
    expect(urls.get("products/p/1199.jpg")).toBe("https://cdn/products/p/1199.jpg");
  });
});

describe("B2: fetchAllPages paginates past 1000 rows", () => {
  it("advances offset by actual rows received until an empty page is returned", async () => {
    const dataset = Array.from({ length: 2350 }, (_, i) => ({ id: i }));
    const ranges: Array<[number, number]> = [];

    const rows = await fetchAllPages(async (from, to) => {
      ranges.push([from, to]);
      return { data: dataset.slice(from, to + 1), error: null };
    }, 1000);

    expect(rows).toHaveLength(2350);
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
      [2350, 3349],
    ]);
  });
});

describe("B3: saveProduct ordering & retry safety", () => {
  it("updates existing product, updates photo order before deleting removed photos, and uses session productId", async () => {
    const callOrder: string[] = [];
    supabaseMocks.productUpdate.mockImplementation(async () => {
      callOrder.push("product.update");
      return { error: null };
    });
    supabaseMocks.imageUpdate.mockImplementation(async () => {
      callOrder.push("image.update");
      return { error: null };
    });
    supabaseMocks.removePhotosServer.mockImplementation(async () => {
      callOrder.push("image.remove");
      return { ok: true };
    });

    const existing = {
      id: "prod-1",
      categoryId: "cat-1",
      name: "Test",
      description: "",
      price: 1000,
      status: "available" as const,
      images: ["u1", "u2"],
      mainImage: "u1",
      photos: [
        { id: "img-1", path: "products/prod-1/1.jpg", url: "u1", isMain: true },
        { id: "img-2", path: "products/prod-1/2.jpg", url: "u2", isMain: false },
      ],
      details: {},
      createdAt: 1,
      featured: false,
    };

    // Keep only img-1, remove img-2
    await saveProduct(
      {
        categoryId: "cat-1",
        name: "Test",
        description: "",
        price: 1000,
        status: "available",
        details: {},
        featured: false,
      },
      [{ key: "img-1", saved: existing.photos[0]!, file: null, preview: "u1" }],
      "img-1",
      existing,
    );

    expect(callOrder).toEqual(["product.update", "image.update", "image.remove"]);
    expect(supabaseMocks.removePhotosServer).toHaveBeenCalledWith({
      data: { productId: "prod-1", imageIds: ["img-2"] },
    });
  });

  it("uses provided session productId and skips insert on retry when isPersisted is true", async () => {
    supabaseMocks.productInsert.mockResolvedValue({ error: null });
    supabaseMocks.productUpdate.mockResolvedValue({ error: null });
    supabaseMocks.imageUpdate.mockResolvedValue({ error: null });
    const onProductPersisted = vi.fn();

    await saveProduct(
      {
        categoryId: "cat-1",
        name: "New Item",
        description: "",
        price: 1000,
        status: "available",
        details: {},
        featured: false,
      },
      [
        {
          key: "k1",
          saved: { id: "img-1", path: "p/1.jpg", url: "u1", isMain: true },
          file: null,
          preview: "u1",
        },
      ],
      "k1",
      undefined,
      { productId: "stable-id-123", isPersisted: false, onProductPersisted },
    );

    expect(supabaseMocks.productInsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: "stable-id-123" }),
    );
    expect(onProductPersisted).toHaveBeenCalledWith("stable-id-123");

    // Retry with isPersisted: true updates instead of inserting a duplicate
    supabaseMocks.productInsert.mockClear();
    await saveProduct(
      {
        categoryId: "cat-1",
        name: "New Item",
        description: "",
        price: 1000,
        status: "available",
        details: {},
        featured: false,
      },
      [
        {
          key: "k1",
          saved: { id: "img-1", path: "p/1.jpg", url: "u1", isMain: true },
          file: null,
          preview: "u1",
        },
      ],
      "k1",
      undefined,
      { productId: "stable-id-123", isPersisted: true },
    );
    expect(supabaseMocks.productInsert).not.toHaveBeenCalled();
    expect(supabaseMocks.productUpdate).toHaveBeenCalledWith("id", "stable-id-123");
  });
});
