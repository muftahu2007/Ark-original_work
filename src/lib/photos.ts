import { PHOTO_MAX_BYTES, PHOTO_TYPES } from "./catalog";

/** Address visitors load photos from. It only serves photos of items visitors may see. */
export function publicPhotoUrl(path: string) {
  return `/api/public/photos/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/**
 * Re-encodes an image in the browser through a canvas so EXIF/GPS metadata is stripped.
 * Preserves orientation (`imageOrientation: "from-image"`), MIME type, and PNG/WebP transparency.
 * Never falls back to the original file if re-encoding fails.
 */
export async function stripPhotoMetadata(file: File): Promise<File> {
  const mime = (PHOTO_TYPES as readonly string[]).includes(file.type) ? file.type : "";
  if (!mime) {
    throw new Error(`${file.name}: photos must be JPEG, PNG or WebP.`);
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, bitmap.width);
    canvas.height = Math.max(1, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas context is unavailable.");
    }
    ctx.drawImage(bitmap, 0, 0);
    const quality = mime === "image/jpeg" ? 0.92 : mime === "image/webp" ? 0.92 : undefined;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));
    if (!blob || blob.size === 0) {
      throw new Error("Image re-encoding produced an empty file.");
    }
    if (blob.size > PHOTO_MAX_BYTES) {
      throw new Error(`${file.name}: photos can be at most 5 MB.`);
    }
    return new File([blob], file.name, { type: mime });
  } catch (error) {
    if (error instanceof Error && error.message.includes("at most 5 MB")) {
      throw error;
    }
    throw new Error(
      `${file.name}: could not process image safely. Please try a different JPEG, PNG, or WebP file.`,
    );
  } finally {
    bitmap?.close();
  }
}

/** A tiny copy of a photo (about 96px) kept with audit log entries. Browser only. */
export async function makeThumbnail(file: Blob): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 96 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const dataUrl = canvas.toDataURL("image/jpeg", 0.6);
    return dataUrl.length <= 30000 ? dataUrl : null;
  } catch {
    return null;
  }
}
