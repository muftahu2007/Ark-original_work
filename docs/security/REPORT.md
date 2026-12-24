# Security & Reliability Fix Report

## Summary

All code-level security (A1–A10), reliability (B1–B5), and housekeeping (C) changes have been implemented and verified with `bunx tsc --noEmit`, `bun run lint` (0 errors, 10 pre-existing `react-refresh/only-export-components` warnings), `bun run test` (8 files, 38 tests passed), and `bun run build`. Built client files in `.output/public` (17 files) were scanned and contain no `SUPABASE_SERVICE_ROLE_KEY`, `CLOUDINARY_API_SECRET`, or `ADMIN_SETUP_TOKEN` values or identifiers.

---

## Status by Item

| Item | Status | Files Changed | Verification & Untested Notes |
| --- | --- | --- | --- |
| **A1. First-Admin takeover** | Fixed | `src/lib/accounts.server.ts`, `src/lib/accounts.functions.ts`, `src/components/admin/AdminLogin.tsx`, `.env.example` | Unit-tested in `src/test/security-fixes.test.ts` (unset/short/mismatched/valid `ADMIN_SETUP_TOKEN` with SHA-256 constant-time byte comparison). UI setup field verified via `tsc` and `vite build` (not tested in a live browser). |
| **A2. `recordFailedLogin` audit log flood** | Fixed | `src/lib/accounts.server.ts` | Unit-tested in `src/test/security-fixes.test.ts` (skips unknown emails, caps at 5 entries per 15 min per email, always returns `{ ok: true }`). |
| **A3. `log_auth_event` customer audit write** | Partly fixed (pending SQL) | `docs/security/pending-migration.sql` | SQL written (`is_staff()` check, allow-list, 20/10-min rate limit, preserved grants & `search_path`). **Not executed against a live database.** |
| **A4. Admin functions on storefront Worker** | Fixed | `src/lib/app-surface.ts`, `src/lib/accounts.functions.ts`, `src/lib/photos.functions.ts`, `scripts/deploy-split.mjs` | Unit-tested in `src/test/security-fixes.test.ts` (`assertAdminSurface` and case-insensitive `checkSurfaceRequest`). Confirmed no storefront path imports `client.server.ts` or `accounts.server.ts`. `deploy-split.mjs` not executed (no deploy). |
| **A5. Secrets file during deploy** | Fixed | `.gitignore`, `scripts/deploy-split.mjs` | Added `.wrangler-secrets-*.json` to `.gitignore`, pre-validated env vars before build/deploy, and set `{ mode: 0o600 }`. **Not executed against Cloudflare (`wrangler deploy` not run).** |
| **A6. Database hardening** | Partly fixed (pending SQL) | `docs/security/pending-migration.sql` | Confirmed zero Supabase Storage usage in `src/`. Added idempotent `NOT VALID` path & `data:image/` CHECK constraints and `DROP POLICY IF EXISTS` for `product-photos`. **Not executed against a live database.** |
| **A7. Photo EXIF/GPS privacy** | Fixed | `src/lib/photos.ts`, `src/lib/admin.ts` | Implemented `stripPhotoMetadata` using `createImageBitmap(..., { imageOrientation: "from-image" })` + canvas re-encode (preserving MIME & transparency, enforcing 5 MB, failing closed). Verified via `tsc` and `vite build`; **not tested in a live browser canvas**. |
| **A8. Upload & token hardening** | Fixed | `src/lib/photos.server.ts`, `src/lib/cloudinary.server.ts` | Unit-tested in `src/test/security-fixes.test.ts` (`Content-Length` pre-check before `formData()`, `crypto.subtle.verify` in `verifyRollbackToken`). |
| **A9. Security headers** | Fixed | `src/server.ts` | Set `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` on all responses, plus HSTS and `Content-Security-Policy: frame-ancestors 'none'` when `APP_SURFACE` is `storefront` or `admin`. Verified via `tsc` and `vite build`; **not probed against a running Worker**. |
| **A10. Swallowed deactivation errors** | Fixed | `src/lib/accounts.server.ts` | Unit-tested in `src/test/security-fixes.test.ts` (surfaces error when `updateUserById` fails while keeping `profiles.active = false` and auditing `{ ban_sync_failed: true }`). |
| **B1. Admin >500 photo URLs** | Fixed | `src/lib/admin.ts` | Unit-tested `fetchAdminPhotoUrlMap` in `src/test/reliability-fixes.test.ts` (1200 paths batched as 500, 500, 200). |
| **B2. 1000-row truncation** | Fixed | `src/lib/catalog-map.ts`, `src/lib/catalog.server.ts`, `src/lib/admin.ts` | Unit-tested `fetchAllPages` in `src/test/reliability-fixes.test.ts` (2350 rows across 4 `.range()` calls). |
| **B3. Product save photo loss / duplicates** | Fixed | `src/lib/admin.ts`, `src/components/admin/CatalogPanels.tsx` | Unit-tested `saveProduct` in `src/test/reliability-fixes.test.ts` (uploads/updates before deleting removed photos; reuses session `productId`; skips insert on retry). Editor React state callbacks verified via `tsc`/build. |
| **B4. Custom field rename & duplicates** | Fixed | `src/lib/admin.ts`, `src/components/admin/CatalogPanels.tsx` | Added duplicate-label rejection and `details` key migration on field rename. Verified via `tsc` and `vite build`; **not tested against a live database**. |
| **B5. Unchecked Supabase errors** | Fixed | `src/lib/photos.server.ts`, `scripts/lib/importer.ts` | Checked `.error` on all pre-delete/read queries in `photos.server.ts` and `importer.ts`. Verified via `tsc`, `vitest`, and `vite build`. |
| **C. Housekeeping** | Partly fixed | `.prettierignore`, `eslint.config.js`, `src/components/admin/AdminOnlyPanels.tsx`, `bun.lock` | `bun audit fix` fixed 4 of 6 vulnerabilities (2 dev-only remain: `esbuild` via `@esbuild-kit/core-utils` and `parse5` via `jsdom`). Updated Accounts subtitle. Ran `bun run format` and `bun run lint` (0 errors). **No separate git commit created because this folder has no `.git` repository.** |

---

## Owner Manual Steps

1. **Apply the pending SQL through Lovable / Supabase SQL Editor**:
   - Run `docs/security/pending-migration.sql` (safe to run more than once).
2. **Set `ADMIN_SETUP_TOKEN`**:
   - Generate a random 32+ character token, set it in `.env` (for local/deploy) and on the Admin Worker (`global-ark-resources-admin`) until the Admin account is claimed, then remove it.
3. **Remove `SUPABASE_SERVICE_ROLE_KEY` from the public storefront Worker**:
   - Run:
     ```bash
     wrangler secret delete SUPABASE_SERVICE_ROLE_KEY --name global-ark-resources
     ```
4. **Harden Supabase Auth settings**:
   - Turn on **Confirm email** for public customer sign-ups.
   - Turn on **Leaked password protection**.
   - Require the **current password** when changing passwords.
   - Enable **CAPTCHA** and **rate limits** (note: enabling CAPTCHA also requires adding the CAPTCHA widget/token in `CustomerAuthDialog.tsx` and `AdminLogin.tsx`).
5. **Restrict Supabase & Google OAuth redirect URLs**:
   - Limit **Redirect URLs** and **Authorized JavaScript origins** strictly to your real production domains (e.g. `https://arkglobalresources.com/**` and your admin domain) and remove `localhost` / temporary `workers.dev` URLs.
6. **Add Cloudflare rate limiting**:
   - On your custom domain in Cloudflare (**Security → WAF → Rate limiting rules**), add rate-limiting rules for `/api/public/photos/*`, `/api/admin/photos`, and auth endpoints.
7. **Re-upload existing photos**:
   - Re-upload any existing product or category photos that may carry original EXIF/GPS location metadata so they are re-encoded cleanly through the new browser sanitizer.
