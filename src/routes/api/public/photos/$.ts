import { createFileRoute } from "@tanstack/react-router";

import { fetchPublicPhoto } from "@/lib/catalog.server";

// Serves shop photos to visitors. Storage itself is closed to visitors: a photo is returned only
// when a signed-out read finds it on a visible product or category; anything else is a 404.
export const Route = createFileRoute("/api/public/photos/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const path = params._splat ?? "";
        if (!/^[A-Za-z0-9/_.-]{1,300}$/.test(path) || path.includes("..")) {
          return new Response("Not found", { status: 404 });
        }
        const upstream = await fetchPublicPhoto(path);
        if (!upstream || !upstream.body) return new Response("Not found", { status: 404 });
        return new Response(upstream.body, {
          headers: {
            "Content-Type": upstream.headers.get("Content-Type") || "image/jpeg",
            "Cache-Control": "public, max-age=300",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
