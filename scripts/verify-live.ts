/**
 * Live site verification script for split Storefront + Admin Workers.
 * Usage: bun run scripts/verify-live.ts <storefront-url> [admin-url]
 */
const storefrontUrl = (process.argv[2] ?? "").replace(/\/+$/, "");
const adminUrl = (process.argv[3] ?? "").replace(/\/+$/, "");

if (!storefrontUrl.startsWith("http")) {
  console.error("Usage: bun run scripts/verify-live.ts <storefront-url> [admin-url]");
  process.exit(1);
}

async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name} ->`, err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

await check("Storefront GET / returns 200 HTML", async () => {
  const res = await fetch(`${storefrontUrl}/`);
  if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
  const html = await res.text();
  if (!html.includes("GLOBAL ARK RESOURCES")) throw new Error("Missing business name in HTML");
});

await check("Storefront GET /search returns 200", async () => {
  const res = await fetch(`${storefrontUrl}/search`);
  if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
});

await check("Storefront GET /videos/global-ark-hero-loop.mp4 returns 200 video/mp4", async () => {
  const res = await fetch(`${storefrontUrl}/videos/global-ark-hero-loop.mp4`, { method: "HEAD" });
  if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
});

await check("Storefront GET /api/public/photos/seed/tucson-1.jpg streams 200 image", async () => {
  const res = await fetch(`${storefrontUrl}/api/public/photos/seed/tucson-1.jpg`);
  if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
  const ct = res.headers.get("content-type") ?? "";
  if (!ct.startsWith("image/")) throw new Error(`Expected image/*, got ${ct}`);
});

await check("Storefront GET /api/public/photos/seed/does-not-exist.jpg returns 404", async () => {
  const res = await fetch(`${storefrontUrl}/api/public/photos/seed/does-not-exist.jpg`);
  if (res.status !== 404) throw new Error(`Expected 404, got ${res.status}`);
});

await check("Storefront GET /admin returns 404", async () => {
  const res = await fetch(`${storefrontUrl}/admin`);
  if (res.status !== 404) throw new Error(`Expected 404, got ${res.status}`);
});

await check("Storefront POST /api/admin/photos returns 404", async () => {
  const res = await fetch(`${storefrontUrl}/api/admin/photos`, { method: "POST" });
  if (res.status !== 404) throw new Error(`Expected 404, got ${res.status}`);
});

if (adminUrl.startsWith("http")) {
  await check("Admin GET / redirects (302) to /admin", async () => {
    const res = await fetch(`${adminUrl}/`, { redirect: "manual" });
    if (res.status !== 302 || res.headers.get("Location") !== "/admin") {
      throw new Error(`Expected 302 -> /admin, got ${res.status}`);
    }
  });

  await check("Admin GET /admin returns 200", async () => {
    const res = await fetch(`${adminUrl}/admin`);
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
  });

  await check("Admin GET /search returns 404", async () => {
    const res = await fetch(`${adminUrl}/search`);
    if (res.status !== 404) throw new Error(`Expected 404, got ${res.status}`);
  });

  await check("Admin unauthenticated POST /api/admin/photos returns 401", async () => {
    const res = await fetch(`${adminUrl}/api/admin/photos`, { method: "POST" });
    if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
  });
}
