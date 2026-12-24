import { createFileRoute } from "@tanstack/react-router";

import { handleAdminPhotoUpload } from "@/lib/photos.server";

export const Route = createFileRoute("/api/admin/photos")({
  server: {
    handlers: {
      POST: async ({ request }) => handleAdminPhotoUpload(request),
    },
  },
});
