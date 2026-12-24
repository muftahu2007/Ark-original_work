import { PHOTO_MAX_BYTES } from "./catalog";

export type ValidatedImage = {
  ok: true;
  mime: "image/jpeg" | "image/png" | "image/webp";
  ext: "jpg" | "png" | "webp";
};

export type InvalidImage = {
  ok: false;
  error: string;
  status: 400 | 413;
};

/**
 * Inspects actual file bytes (magic numbers) and size so a browser cannot bypass
 * MIME type or 5 MB limits by spoofing headers or File.type.
 */
export function validatePhotoBytes(bytes: Uint8Array): ValidatedImage | InvalidImage {
  if (bytes.byteLength === 0) {
    return { ok: false, error: "Photo file is empty.", status: 400 };
  }
  if (bytes.byteLength > PHOTO_MAX_BYTES) {
    return { ok: false, error: "Photos can be at most 5 MB.", status: 413 };
  }

  // JPEG: FF D8 FF
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ok: true, mime: "image/jpeg", ext: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ok: true, mime: "image/png", ext: "png" };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ok: true, mime: "image/webp", ext: "webp" };
  }

  return { ok: false, error: "Photos must be JPEG, PNG or WebP.", status: 400 };
}
