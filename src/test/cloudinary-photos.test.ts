import { describe, expect, it, vi } from "vitest";

import { PHOTO_MAX_BYTES } from "@/lib/catalog";
import { createExpiringDownloadUrl, signCloudinaryParams } from "@/lib/cloudinary.server";
import { validatePhotoBytes } from "@/lib/photo-validation";
import { handleAdminPhotoUpload } from "@/lib/photos.server";

function makeUploadRequest(folder: string, bytes: Uint8Array): Request {
  const fileLike = {
    size: bytes.byteLength,
    arrayBuffer: async () =>
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
  const form = {
    get: (key: string) => (key === "folder" ? folder : key === "file" ? fileLike : null),
  };
  return {
    headers: new Headers(),
    formData: async () => form,
  } as unknown as Request;
}

const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP_HEADER = new Uint8Array([
  0x52,
  0x49,
  0x46,
  0x46, // RIFF
  0x24,
  0x00,
  0x00,
  0x00,
  0x57,
  0x45,
  0x42,
  0x50, // WEBP
]);

describe("validatePhotoBytes", () => {
  it("accepts JPEG, PNG, and WebP magic bytes", () => {
    expect(validatePhotoBytes(JPEG_HEADER)).toEqual({ ok: true, mime: "image/jpeg", ext: "jpg" });
    expect(validatePhotoBytes(PNG_HEADER)).toEqual({ ok: true, mime: "image/png", ext: "png" });
    expect(validatePhotoBytes(WEBP_HEADER)).toEqual({ ok: true, mime: "image/webp", ext: "webp" });
  });

  it("rejects spoofed or unsupported file bytes and > 5 MB payloads", () => {
    const fakeSvg = new TextEncoder().encode("<svg><script>alert(1)</script></svg>");
    expect(validatePhotoBytes(fakeSvg)).toMatchObject({ ok: false, status: 400 });
    expect(validatePhotoBytes(new Uint8Array(0))).toMatchObject({ ok: false, status: 400 });

    const oversized = new Uint8Array(PHOTO_MAX_BYTES + 1);
    oversized.set(JPEG_HEADER, 0);
    expect(validatePhotoBytes(oversized)).toMatchObject({ ok: false, status: 413 });
  });
});

describe("handleAdminPhotoUpload", () => {
  it("rejects non-staff callers", async () => {
    const res = await handleAdminPhotoUpload(makeUploadRequest("categories", JPEG_HEADER), {
      verifyStaff: async () => ({ ok: false, status: 403, error: "Staff access required" }),
    });
    expect(res.status).toBe(403);
  });

  it("blocks browser bypass attempts with spoofed MIME type or oversized file", async () => {
    const upload = vi.fn();

    // 1. Spoofed MIME type / non-image bytes
    const spoofedRes = await handleAdminPhotoUpload(
      makeUploadRequest("products/item-1", new TextEncoder().encode("not an image")),
      { verifyStaff: async () => ({ ok: true, userClient: {} as never }), upload },
    );
    expect(spoofedRes.status).toBe(400);
    expect(upload).not.toHaveBeenCalled();

    // 2. Oversized file (> 5 MB)
    const big = new Uint8Array(PHOTO_MAX_BYTES + 1);
    big.set(PNG_HEADER, 0);
    const bigRes = await handleAdminPhotoUpload(makeUploadRequest("products/item-1", big), {
      verifyStaff: async () => ({ ok: true, userClient: {} as never }),
      upload,
    });
    expect(bigRes.status).toBe(413);
    expect(upload).not.toHaveBeenCalled();
  });

  it("uploads valid staff photos with signed Cloudinary upload", async () => {
    const upload = vi.fn(async () => undefined);
    const makeRollbackToken = vi.fn(async () => "tok-123");

    const res = await handleAdminPhotoUpload(makeUploadRequest("products/item-1", PNG_HEADER), {
      verifyStaff: async () => ({ ok: true, userClient: {} as never }),
      upload,
      makeRollbackToken,
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { path: string; rollbackToken: string };
    expect(json.path).toMatch(/^products\/item-1\/[0-9a-f-]+\.png$/);
    expect(json.rollbackToken).toBe("tok-123");
    expect(upload).toHaveBeenCalledTimes(1);
  });
});

describe("Cloudinary Web Crypto signing", () => {
  it("computes deterministic SHA-1 signatures and expiring admin download URLs", async () => {
    const sig = await signCloudinaryParams(
      { public_id: "products/a/b", timestamp: 1700000000, type: "authenticated" },
      "secret123",
    );
    expect(sig).toMatch(/^[0-9a-f]{40}$/);

    process.env["CLOUDINARY_CLOUD_NAME"] = "demo-cloud";
    process.env["CLOUDINARY_API_KEY"] = "key-123";
    process.env["CLOUDINARY_API_SECRET"] = "secret123";

    const url = await createExpiringDownloadUrl("products/a/b.webp", 600);
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe(
      "https://api.cloudinary.com/v1_1/demo-cloud/image/download",
    );
    expect(parsed.searchParams.get("type")).toBe("authenticated");
    expect(parsed.searchParams.get("public_id")).toBe("products/a/b");
    expect(parsed.searchParams.get("format")).toBe("webp");
    expect(Number(parsed.searchParams.get("expires_at"))).toBeGreaterThan(
      Math.floor(Date.now() / 1000),
    );
  });
});
