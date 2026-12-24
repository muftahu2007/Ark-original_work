import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";

import { importManifestSchema, runStoreImport } from "../../scripts/lib/importer";
import { makeNodeThumbnail } from "../../scripts/lib/thumbnail";

async function makeSamplePngBytes(): Promise<Uint8Array> {
  const buf = await sharp({
    create: { width: 240, height: 180, channels: 3, background: { r: 30, g: 60, b: 110 } },
  })
    .png()
    .toBuffer();
  return new Uint8Array(buf);
}

describe("makeNodeThumbnail", () => {
  it("generates a <=30KB JPEG data URL outside the browser", async () => {
    const png = await makeSamplePngBytes();
    const dataUrl = await makeNodeThumbnail(png);
    expect(dataUrl).not.toBeNull();
    expect(dataUrl!.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(dataUrl!.length).toBeLessThanOrEqual(30_000);
  });
});

describe("runStoreImport", () => {
  it("validates manifest and photos in --dry-run mode with zero writes or uploads", async () => {
    const png = await makeSamplePngBytes();
    const uploadPhoto = vi.fn();
    const fromMock = vi.fn(() => ({
      select: vi.fn(async () => ({ data: [], error: null })),
      upsert: vi.fn(async () => ({ error: null })),
      insert: vi.fn(async () => ({ error: null })),
      update: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })),
    }));
    const createUser = vi.fn();

    const manifest = importManifestSchema.parse({
      siteSettings: { business_name: "GLOBAL ARK RESOURCES" },
      categories: [{ id: "c1", slug: "kitchen", name: "Kitchen", image_file: "blender.png" }],
      products: [
        { id: "p1", category_id: "c1", name: "Blender", price: 85000, status: "available" },
      ],
      productImages: [{ product_id: "p1", file: "blender.png", sort_order: 0, is_main: true }],
      accounts: [{ email: "admin@example.com", role: "admin" }],
    });

    const report = await runStoreImport(
      { manifest, photosDir: "/tmp/photos", dryRun: true },
      {
        supabaseAdmin: { from: fromMock, auth: { admin: { createUser } } } as never,
        uploadPhoto,
        readFile: async () => png,
      },
    );

    expect(report.dryRun).toBe(true);
    expect(report.photos.validated).toBe(1);
    expect(report.photos.uploaded).toBe(0);
    expect(report.categories.processed).toBe(1);
    expect(report.products.processed).toBe(1);
    expect(report.accounts.created).toBe(0);
    expect(uploadPhoto).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });

  it("rejects non-image photo bytes before writing anything", async () => {
    const manifest = importManifestSchema.parse({
      categories: [{ id: "c1", slug: "kitchen", name: "Kitchen", image_file: "bad.jpg" }],
    });

    await expect(
      runStoreImport(
        { manifest, photosDir: "/tmp/photos", dryRun: true },
        {
          supabaseAdmin: { from: vi.fn(), auth: { admin: { createUser: vi.fn() } } } as never,
          readFile: async () => new TextEncoder().encode("not-an-image"),
        },
      ),
    ).rejects.toThrow(/Invalid photo "bad\.jpg"/);
  });
});
