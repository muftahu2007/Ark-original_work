import sharp from "sharp";

const MAX_THUMBNAIL_DATA_URL_LENGTH = 30_000;

/**
 * Generates a small (~96px) JPEG data URL thumbnail outside the browser for
 * `categories.image_thumbnail`, `product_images.thumbnail`, and `audit_log.thumbnail`.
 */
export async function makeNodeThumbnail(bytes: Uint8Array): Promise<string | null> {
  try {
    const out = await sharp(bytes)
      .rotate()
      .resize(96, 96, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 60 })
      .toBuffer();
    const dataUrl = `data:image/jpeg;base64,${out.toString("base64")}`;
    return dataUrl.length <= MAX_THUMBNAIL_DATA_URL_LENGTH ? dataUrl : null;
  } catch {
    return null;
  }
}
