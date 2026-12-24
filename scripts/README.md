# Store Data & Photo Import

## Recommended Workflow

1. **Always dry-run first** (validates JSON, image magic bytes, 5 MB limit, and non-browser 96px thumbnails without writing to Postgres, Auth, or Cloudinary):

   ```bash
   bun run import -- --data path/to/manifest.json --photos path/to/photos --dry-run
   ```

2. **Test against a throwaway Supabase project first** (because `audit_log` entries are immutable):

   ```bash
   bun run import -- --env-file .env.throwaway --data path/to/manifest.json --photos path/to/photos
   ```

3. **Run live import** against your target `.env`:
   ```bash
   bun run import -- --env-file .env --data path/to/manifest.json --photos path/to/photos
   ```
