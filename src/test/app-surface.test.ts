import { describe, expect, it } from "vitest";

import { checkSurfaceRequest } from "@/lib/app-surface";

describe("checkSurfaceRequest", () => {
  it("allows all routes when surface is all", () => {
    expect(checkSurfaceRequest("/admin", "all")).toBeNull();
    expect(checkSurfaceRequest("/api/admin/photos", "all")).toBeNull();
    expect(checkSurfaceRequest("/", "all")).toBeNull();
  });

  it("returns 404 for /admin and /api/admin/* in storefront mode", () => {
    expect(checkSurfaceRequest("/admin", "storefront")?.status).toBe(404);
    expect(checkSurfaceRequest("/admin/settings", "storefront")?.status).toBe(404);
    expect(checkSurfaceRequest("/api/admin/photos", "storefront")?.status).toBe(404);

    expect(checkSurfaceRequest("/", "storefront")).toBeNull();
    expect(checkSurfaceRequest("/search", "storefront")).toBeNull();
    expect(checkSurfaceRequest("/cart", "storefront")).toBeNull();
    expect(checkSurfaceRequest("/api/public/photos/seed/tucson-1.jpg", "storefront")).toBeNull();
  });

  it("redirects / to /admin and blocks storefront-only routes in admin mode", () => {
    const rootRes = checkSurfaceRequest("/", "admin");
    expect(rootRes?.status).toBe(302);
    expect(rootRes?.headers.get("Location")).toBe("/admin");

    expect(checkSurfaceRequest("/search", "admin")?.status).toBe(404);
    expect(checkSurfaceRequest("/cart", "admin")?.status).toBe(404);
    expect(checkSurfaceRequest("/product/abc", "admin")?.status).toBe(404);

    expect(checkSurfaceRequest("/admin", "admin")).toBeNull();
    expect(checkSurfaceRequest("/api/admin/photos", "admin")).toBeNull();
  });
});
