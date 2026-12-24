import { createFileRoute } from "@tanstack/react-router";

import { NotAvailableState, ShopShell } from "@/components/eshop/ShopLayout";

export const Route = createFileRoute("/not-available")({
  component: NotAvailablePage,
  head: () => ({
    meta: [
      { title: "Not available | Global Ark Resources" },
      {
        name: "description",
        content: "This Global Ark Resources page or product is no longer available.",
      },
      { property: "og:title", content: "Not available | Global Ark Resources" },
      { property: "og:description", content: "Browse the latest finds from Global Ark Resources." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function NotAvailablePage() {
  return (
    <ShopShell>
      <NotAvailableState />
    </ShopShell>
  );
}
