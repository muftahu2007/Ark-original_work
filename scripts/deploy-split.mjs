import fs from "node:fs";
import { execFileSync } from "node:child_process";

const target = process.argv[2];
if (target !== "storefront" && target !== "admin") {
  console.error("Usage: bun run scripts/deploy-split.mjs <storefront|admin>");
  process.exit(1);
}

const commonSecretKeys = [
  "SUPABASE_PROJECT_ID",
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
];

const adminOnlySecretKeys = ["SUPABASE_SERVICE_ROLE_KEY"];

const requiredKeys =
  target === "admin" ? [...commonSecretKeys, ...adminOnlySecretKeys] : commonSecretKeys;
const secrets = {
  APP_SURFACE: target,
};

for (const k of requiredKeys) {
  const v = process.env[k]?.trim();
  if (!v) throw new Error(`Missing required env var: ${k}`);
  secrets[k] = v;
}

if (target === "admin") {
  const setupToken = process.env["ADMIN_SETUP_TOKEN"]?.trim();
  if (setupToken) {
    secrets["ADMIN_SETUP_TOKEN"] = setupToken;
  }
}

const workerName = target === "storefront" ? "global-ark-resources" : "global-ark-resources-admin";

console.log(`Building ${target} Worker (${workerName})...`);
execFileSync("bunx", ["vite", "build"], {
  stdio: "inherit",
  env: {
    ...process.env,
    WORKER_NAME: workerName,
    VITE_APP_SURFACE: target,
    APP_SURFACE: target,
  },
});

console.log(`Deploying ${workerName}...`);
execFileSync("bunx", ["wrangler", "deploy"], { stdio: "inherit" });

const tmpPath = `.wrangler-secrets-${target}.json`;
fs.writeFileSync(tmpPath, JSON.stringify(secrets), { mode: 0o600 });
try {
  console.log(`Uploading runtime secrets for ${workerName}...`);
  execFileSync(
    "bunx",
    ["wrangler", "secret", "bulk", tmpPath, "--config", ".output/server/wrangler.json"],
    {
      stdio: "inherit",
    },
  );
} finally {
  fs.rmSync(tmpPath, { force: true });
}
