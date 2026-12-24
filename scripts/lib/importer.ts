import fs from "node:fs/promises";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database, Json } from "../../src/integrations/supabase/types";
import { uploadSignedPhoto } from "../../src/lib/cloudinary.server";
import { validatePhotoBytes } from "../../src/lib/photo-validation";
import { makeNodeThumbnail } from "./thumbnail";

export const importManifestSchema = z.object({
  siteSettings: z
    .object({
      business_name: z.string().optional(),
      description: z.string().optional(),
      whatsapp_number: z.string().optional(),
      enquiry_greeting: z.string().optional(),
      chat_greeting: z.string().optional(),
      address: z.string().optional(),
      email: z.string().optional(),
      homepage_banner: z.string().optional(),
    })
    .optional(),
  categories: z
    .array(
      z.object({
        id: z.string().min(1),
        slug: z.string().min(1),
        name: z.string().min(1),
        description: z.string().default(""),
        hidden: z.boolean().default(false),
        sort_order: z.number().int().default(0),
        fields: z.array(z.unknown()).default([]),
        image_file: z.string().min(1).optional(),
        storage_path: z.string().min(1).optional(),
      }),
    )
    .default([]),
  products: z
    .array(
      z.object({
        id: z.string().min(1),
        category_id: z.string().min(1),
        name: z.string().min(1),
        description: z.string().default(""),
        price: z.number().positive().nullable().default(null),
        status: z.enum(["available", "sold", "hidden"]).default("available"),
        details: z.record(z.string(), z.string()).default({}),
        featured: z.boolean().default(false),
      }),
    )
    .default([]),
  productImages: z
    .array(
      z.object({
        product_id: z.string().min(1),
        file: z.string().min(1),
        storage_path: z.string().min(1).optional(),
        sort_order: z.number().int().default(0),
        is_main: z.boolean().default(false),
      }),
    )
    .default([]),
  accounts: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        email: z.string().email(),
        role: z.enum(["admin", "staff"]),
        active: z.boolean().default(true),
      }),
    )
    .default([]),
});

export type ImportManifest = z.infer<typeof importManifestSchema>;

export type ImportOptions = {
  manifest: ImportManifest;
  photosDir: string;
  dryRun: boolean;
};

export type ImportReport = {
  dryRun: boolean;
  siteSettingsUpdated: boolean;
  categories: { processed: number };
  products: { processed: number };
  photos: { validated: number; uploaded: number; skippedExisting: number };
  accounts: { processed: number; created: number; skippedExisting: number };
  warnings: string[];
};

export type ImportDeps = {
  supabaseAdmin: SupabaseClient<Database>;
  uploadPhoto?: typeof uploadSignedPhoto;
  makeThumbnail?: typeof makeNodeThumbnail;
  readFile?: (filePath: string) => Promise<Uint8Array>;
};

export async function runStoreImport(
  options: ImportOptions,
  deps: ImportDeps,
): Promise<ImportReport> {
  const { manifest, photosDir, dryRun } = options;
  const upload = deps.uploadPhoto ?? uploadSignedPhoto;
  const makeThumb = deps.makeThumbnail ?? makeNodeThumbnail;
  const readFile = deps.readFile ?? (async (p: string) => new Uint8Array(await fs.readFile(p)));

  const report: ImportReport = {
    dryRun,
    siteSettingsUpdated: false,
    categories: { processed: 0 },
    products: { processed: 0 },
    photos: { validated: 0, uploaded: 0, skippedExisting: 0 },
    accounts: { processed: 0, created: 0, skippedExisting: 0 },
    warnings: [],
  };

  // 1. Validate all referenced local photo files upfront (magic bytes + 5 MB + thumbnail)
  const resolvedPhotos = new Map<
    string,
    { bytes: Uint8Array; mime: string; ext: string; thumbnail: string | null }
  >();
  const allFileRefs = [
    ...manifest.categories.flatMap((c) => (c.image_file ? [c.image_file] : [])),
    ...manifest.productImages.map((img) => img.file),
  ];

  for (const relFile of new Set(allFileRefs)) {
    const absPath = path.resolve(photosDir, relFile);
    const bytes = await readFile(absPath);
    const validated = validatePhotoBytes(bytes);
    if (!validated.ok) {
      throw new Error(`Invalid photo "${relFile}": ${validated.error}`);
    }
    const thumbnail = await makeThumb(bytes);
    if (!thumbnail) {
      report.warnings.push(`Could not generate <=30KB thumbnail for "${relFile}".`);
    }
    resolvedPhotos.set(relFile, { bytes, mime: validated.mime, ext: validated.ext, thumbnail });
    report.photos.validated++;
  }

  // 2. Site settings
  if (manifest.siteSettings) {
    const cleanSettings = Object.fromEntries(
      Object.entries(manifest.siteSettings).filter(([, v]) => v !== undefined),
    ) as Database["public"]["Tables"]["site_settings"]["Update"];
    if (Object.keys(cleanSettings).length > 0) {
      if (!dryRun) {
        const { error } = await deps.supabaseAdmin
          .from("site_settings")
          .update(cleanSettings)
          .eq("id", true);
        if (error) throw new Error(`site_settings update failed: ${error.message}`);
      }
      report.siteSettingsUpdated = true;
    }
  }

  // 3. Categories
  for (const cat of manifest.categories) {
    const photo = cat.image_file ? resolvedPhotos.get(cat.image_file) : undefined;
    const storagePath =
      cat.storage_path ?? (cat.image_file && photo ? `categories/${cat.slug}.${photo.ext}` : null);

    if (!dryRun) {
      if (photo && storagePath) {
        await upload(storagePath, photo.bytes, photo.mime);
        report.photos.uploaded++;
      }
      const { error } = await deps.supabaseAdmin.from("categories").upsert(
        {
          id: cat.id,
          slug: cat.slug,
          name: cat.name,
          description: cat.description,
          hidden: cat.hidden,
          sort_order: cat.sort_order,
          fields: cat.fields as unknown as Json[],
          image_path: storagePath,
          image_thumbnail: photo?.thumbnail ?? null,
        },
        { onConflict: "id" },
      );
      if (error) throw new Error(`Category "${cat.name}" upsert failed: ${error.message}`);
    }
    report.categories.processed++;
  }

  // 4. Products
  for (const prod of manifest.products) {
    if (!dryRun) {
      const { error } = await deps.supabaseAdmin.from("products").upsert(
        {
          id: prod.id,
          category_id: prod.category_id,
          name: prod.name,
          description: prod.description,
          price: prod.price,
          status: prod.status,
          details: prod.details,
          featured: prod.featured,
        },
        { onConflict: "id" },
      );
      if (error) throw new Error(`Product "${prod.id}" upsert failed: ${error.message}`);
    }
    report.products.processed++;
  }

  // 5. Product images
  const existingPathsRes = await deps.supabaseAdmin.from("product_images").select("storage_path");
  if (existingPathsRes.error) {
    throw new Error(`Failed to read existing product_images: ${existingPathsRes.error.message}`);
  }
  const existingPaths = new Set((existingPathsRes.data ?? []).map((r) => r.storage_path));

  for (const img of manifest.productImages) {
    const photo = resolvedPhotos.get(img.file);
    if (!photo) throw new Error(`Missing resolved photo for "${img.file}"`);
    const baseName = path
      .basename(img.file, path.extname(img.file))
      .replace(/[^A-Za-z0-9_-]+/g, "-");
    const storagePath =
      img.storage_path ?? `products/${img.product_id}/${img.sort_order}-${baseName}.${photo.ext}`;

    if (existingPaths.has(storagePath)) {
      report.photos.skippedExisting++;
      continue;
    }

    if (!dryRun) {
      await upload(storagePath, photo.bytes, photo.mime);
      report.photos.uploaded++;
      const { error } = await deps.supabaseAdmin.from("product_images").insert({
        product_id: img.product_id,
        storage_path: storagePath,
        thumbnail: photo.thumbnail,
        sort_order: img.sort_order,
        is_main: img.is_main,
      });
      if (error)
        throw new Error(`product_images insert failed for "${storagePath}": ${error.message}`);
    }
  }

  // 6. Accounts (auth.users + profiles + user_roles)
  const existingProfilesRes = await deps.supabaseAdmin.from("profiles").select("id, email");
  if (existingProfilesRes.error) {
    throw new Error(`Failed to read existing profiles: ${existingProfilesRes.error.message}`);
  }
  const profileByEmail = new Map(
    (existingProfilesRes.data ?? []).map((p) => [p.email.toLowerCase(), p.id]),
  );

  for (const acct of manifest.accounts) {
    const emailLower = acct.email.trim().toLowerCase();
    report.accounts.processed++;
    const existingId = profileByEmail.get(emailLower);

    if (existingId) {
      report.accounts.skippedExisting++;
      continue;
    }

    if (!dryRun) {
      const tempPassword = `${crypto.randomUUID()}Aa1!`;
      const created = await deps.supabaseAdmin.auth.admin.createUser({
        ...(acct.id ? { id: acct.id } : {}),
        email: emailLower,
        password: tempPassword,
        email_confirm: true,
      });
      if (created.error || !created.data.user) {
        throw new Error(
          `Account createUser failed for "${emailLower}": ${created.error?.message ?? "unknown"}`,
        );
      }
      const userId = created.data.user.id;
      const profileErr = await deps.supabaseAdmin
        .from("profiles")
        .upsert({ id: userId, email: emailLower, active: acct.active }, { onConflict: "id" });
      if (profileErr.error) {
        throw new Error(`Profile upsert failed for "${emailLower}": ${profileErr.error.message}`);
      }
      const roleErr = await deps.supabaseAdmin
        .from("user_roles")
        .upsert({ user_id: userId, role: acct.role }, { onConflict: "user_id,role" });
      if (roleErr.error) {
        throw new Error(`Role upsert failed for "${emailLower}": ${roleErr.error.message}`);
      }
      report.accounts.created++;
      report.warnings.push(
        `Created ${acct.role} "${emailLower}" with a random one-time password; send a password reset before first login.`,
      );
    }
  }

  return report;
}
