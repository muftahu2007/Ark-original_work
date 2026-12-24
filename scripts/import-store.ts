import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "../src/integrations/supabase/types";
import { importManifestSchema, runStoreImport } from "./lib/importer";

function parseArgs(argv: string[]) {
  let dataPath = "";
  let photosDir = ".";
  let dryRun = false;
  let envFile = "";

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") dryRun = true;
    else if (arg === "--data" && argv[i + 1]) dataPath = argv[++i]!;
    else if (arg === "--photos" && argv[i + 1]) photosDir = argv[++i]!;
    else if (arg === "--env-file" && argv[i + 1]) envFile = argv[++i]!;
    else if (arg === "--help" || arg === "-h") {
      console.log(
        `Usage: bun run scripts/import-store.ts --data <manifest.json> [--photos <dir>] [--dry-run] [--env-file <.env>]`,
      );
      process.exit(0);
    }
  }

  if (!dataPath) {
    console.error("Error: --data <manifest.json> is required. Pass --help for usage.");
    process.exit(1);
  }
  return { dataPath, photosDir, dryRun, envFile };
}

async function loadEnvFile(envFile: string) {
  if (!envFile) return;
  const raw = await fs.readFile(path.resolve(envFile), "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  await loadEnvFile(args.envFile);

  const url = process.env["SUPABASE_URL"];
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !serviceKey) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }

  const rawJson = await fs.readFile(path.resolve(args.dataPath), "utf8");
  const manifest = importManifestSchema.parse(JSON.parse(rawJson));

  const supabaseAdmin = createClient<Database>(url, serviceKey, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });

  const report = await runStoreImport(
    {
      manifest,
      photosDir: path.resolve(args.photosDir),
      dryRun: args.dryRun,
    },
    { supabaseAdmin },
  );

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
