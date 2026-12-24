export type AppSurface = "all" | "storefront" | "admin";

export function getServerAppSurface(): AppSurface {
  const raw = (process.env["APP_SURFACE"] ?? import.meta.env["VITE_APP_SURFACE"] ?? "all")
    .trim()
    .toLowerCase();
  if (raw === "storefront" || raw === "admin") return raw;
  return "all";
}

export function getClientAppSurface(): AppSurface {
  const raw = (import.meta.env["VITE_APP_SURFACE"] ?? "all").trim().toLowerCase();
  if (raw === "storefront" || raw === "admin") return raw;
  return "all";
}

export function checkSurfaceRequest(pathname: string, surface: AppSurface): Response | null {
  if (surface === "all") return null;
  const path = pathname.toLowerCase();

  if (surface === "storefront") {
    if (
      path === "/admin" ||
      path.startsWith("/admin/") ||
      path === "/api/admin" ||
      path.startsWith("/api/admin/")
    ) {
      return new Response("Not found", { status: 404 });
    }
    return null;
  }

  // surface === "admin"
  if (path === "/") {
    return new Response(null, { status: 302, headers: { Location: "/admin" } });
  }
  if (
    path === "/search" ||
    path === "/cart" ||
    path === "/not-available" ||
    path.startsWith("/category/") ||
    path.startsWith("/product/")
  ) {
    return new Response("Not found", { status: 404 });
  }
  return null;
}

export function assertAdminSurface(surface: AppSurface = getServerAppSurface()): void {
  if (surface === "storefront") {
    throw Object.assign(new Error("Not found"), { statusCode: 404 });
  }
}
