type CloudinaryConfig = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
};

function getCloudinaryConfig(): CloudinaryConfig {
  const cloudName = process.env["CLOUDINARY_CLOUD_NAME"]?.trim();
  const apiKey = process.env["CLOUDINARY_API_KEY"]?.trim();
  const apiSecret = process.env["CLOUDINARY_API_SECRET"]?.trim();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Cloudinary storage is not configured");
  }
  return { cloudName, apiKey, apiSecret };
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha1Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-1", data);
  return toHex(digest);
}

async function sha1Base64Url(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-1", data);
  return toBase64Url(digest);
}

export async function signCloudinaryParams(
  params: Record<string, string | number>,
  apiSecret: string,
): Promise<string> {
  const serialized = Object.keys(params)
    .sort()
    .filter((key) => params[key] !== undefined && params[key] !== "")
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return sha1Hex(`${serialized}${apiSecret}`);
}

/** Splits `folder/uuid.jpg` into `{ publicId: "folder/uuid", format: "jpg" }`. */
export function splitStoragePath(storagePath: string): { publicId: string; format: string } {
  const clean = storagePath.replace(/^\/+/, "");
  const dot = clean.lastIndexOf(".");
  if (dot <= 0 || dot === clean.length - 1) {
    return { publicId: clean, format: "jpg" };
  }
  return { publicId: clean.slice(0, dot), format: clean.slice(dot + 1).toLowerCase() };
}

export async function uploadSignedPhoto(
  storagePath: string,
  bytes: Uint8Array,
  mime: string,
): Promise<void> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const { publicId } = splitStoragePath(storagePath);
  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign = {
    allowed_formats: "jpg,png,webp",
    public_id: publicId,
    timestamp,
    type: "authenticated",
  };
  const signature = await signCloudinaryParams(paramsToSign, apiSecret);

  const form = new FormData();
  const blobBytes = new Uint8Array(bytes.byteLength);
  blobBytes.set(bytes);
  form.append(
    "file",
    new Blob([blobBytes], { type: mime }),
    storagePath.split("/").pop() ?? "photo.jpg",
  );
  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("public_id", publicId);
  form.append("type", "authenticated");
  form.append("allowed_formats", "jpg,png,webp");
  form.append("signature", signature);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
    {
      method: "POST",
      body: form,
    },
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Cloudinary upload failed (${res.status}): ${text.slice(0, 200)}`);
  }
}

export async function destroySignedPhoto(storagePath: string): Promise<void> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const { publicId } = splitStoragePath(storagePath);
  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign = {
    invalidate: "true",
    public_id: publicId,
    timestamp,
    type: "authenticated",
  };
  const signature = await signCloudinaryParams(paramsToSign, apiSecret);

  const body = new URLSearchParams({
    api_key: apiKey,
    invalidate: "true",
    public_id: publicId,
    signature,
    timestamp: String(timestamp),
    type: "authenticated",
  });

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`,
    {
      method: "POST",
      body,
    },
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Cloudinary delete failed (${res.status}): ${text.slice(0, 200)}`);
  }
}

/**
 * Generates an expiring Cloudinary download URL (uses `/image/download` with `expires_at`),
 * suitable for short-lived admin previews.
 */
export async function createExpiringDownloadUrl(
  storagePath: string,
  ttlSeconds = 3600,
): Promise<string> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const { publicId, format } = splitStoragePath(storagePath);
  const timestamp = Math.floor(Date.now() / 1000);
  const expiresAt = timestamp + ttlSeconds;
  const paramsToSign = {
    expires_at: expiresAt,
    format,
    public_id: publicId,
    timestamp,
    type: "authenticated",
  };
  const signature = await signCloudinaryParams(paramsToSign, apiSecret);
  const query = new URLSearchParams({
    api_key: apiKey,
    expires_at: String(expiresAt),
    format,
    public_id: publicId,
    signature,
    timestamp: String(timestamp),
    type: "authenticated",
  });
  return `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/download?${query.toString()}`;
}

/**
 * Signed authenticated delivery URL used strictly server-side to fetch image bytes
 * for streaming through `/api/public/photos/$`. Never exposed or redirected to visitors.
 */
export async function createAuthenticatedDeliveryUrl(storagePath: string): Promise<string> {
  const { cloudName, apiSecret } = getCloudinaryConfig();
  const cleanPath = storagePath.replace(/^\/+/, "");
  const digest = await sha1Base64Url(`${cleanPath}${apiSecret}`);
  const signature = digest.slice(0, 8);
  const encodedPath = cleanPath.split("/").map(encodeURIComponent).join("/");
  return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/authenticated/s--${signature}--/${encodedPath}`;
}

/** Fetches the authenticated image from Cloudinary on the server so it can be streamed to visitors. */
export async function fetchCloudinaryAuthenticatedPhoto(
  storagePath: string,
): Promise<Response | null> {
  const signedUrl = await createAuthenticatedDeliveryUrl(storagePath);
  const res = await fetch(signedUrl);
  if (!res.ok || !res.body) return null;
  return res;
}

/** Creates an HMAC token proving a newly uploaded path was issued by this server (for DB-failure rollback). */
export async function createRollbackToken(storagePath: string): Promise<string> {
  const { apiSecret } = getCloudinaryConfig();
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(apiSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${storagePath}:${expiresAt}`),
  );
  return `${expiresAt}.${toBase64Url(sig)}`;
}

function fromBase64Url(str: string): Uint8Array {
  const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function verifyRollbackToken(storagePath: string, token: string): Promise<boolean> {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const expiresAt = Number(parts[0]);
  if (!Number.isFinite(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) return false;
  const { apiSecret } = getCloudinaryConfig();
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(apiSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  let sigBytes: Uint8Array;
  try {
    sigBytes = fromBase64Url(parts[1]);
  } catch {
    return false;
  }
  const sigBuffer = new Uint8Array(sigBytes.byteLength);
  sigBuffer.set(sigBytes);
  return crypto.subtle.verify(
    "HMAC",
    key,
    sigBuffer,
    new TextEncoder().encode(`${storagePath}:${expiresAt}`),
  );
}
