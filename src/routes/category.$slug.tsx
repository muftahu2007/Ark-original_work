import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
} from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";

import { NotAvailableState, ProductGrid, ShopShell } from "@/components/eshop/ShopLayout";
import { getPublicProducts } from "@/lib/catalog";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/category/$slug")({
  validateSearch: z.object({
    availability: z.string().optional(),
    sort: z.string().optional(),
    page: z.coerce.number().optional(),
  }),
  component: CategoryPage,
  head: ({ params }) => {
    const label = params.slug.charAt(0).toUpperCase() + params.slug.slice(1);
    return {
      meta: [
        { title: `${label} | Global Ark Resources` },
        {
          name: "description",
          content: `Browse ${label.toLowerCase()} available from Global Ark Resources. Enquire directly on WhatsApp.`,
        },
        { property: "og:title", content: `${label} | Global Ark Resources` },
        {
          property: "og:description",
          content: `Explore the ${label.toLowerCase()} collection at Global Ark Resources.`,
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
});

function CategoryPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { categories, products } = useStore();
  const category = categories.find((item) => item.slug === slug && !item.hidden);
  if (!category)
    return (
      <ShopShell>
        <NotAvailableState
          title="This collection isn't available"
          message="It may have moved or been hidden. Head home to see the latest finds."
        />
      </ShopShell>
    );

  const availability = search.availability ?? "all";
  const sort = search.sort ?? "newest";
  const page = Math.max(1, Math.floor(search.page ?? 1));
  const perPage = 2;
  let visible = getPublicProducts(products, categories).filter(
    (product) => product.categoryId === category.id,
  );
  if (availability !== "all")
    visible = visible.filter((product) => product.status === availability);
  if (sort === "low")
    visible = [...visible].sort(
      (a, b) => (a.price ?? Number.MAX_SAFE_INTEGER) - (b.price ?? Number.MAX_SAFE_INTEGER),
    );
  if (sort === "high")
    visible = [...visible].sort(
      (a, b) => (b.price ?? Number.NEGATIVE_INFINITY) - (a.price ?? Number.NEGATIVE_INFINITY),
    );
  const pages = Math.max(1, Math.ceil(visible.length / perPage));
  const activePage = Math.min(page, pages);
  const pagedProducts = visible.slice((activePage - 1) * perPage, activePage * perPage);
  const updateAvailability = (value: string) =>
    void navigate({ search: (previous) => ({ ...previous, availability: value, page: 1 }) });
  const updateSort = (value: string) =>
    void navigate({ search: (previous) => ({ ...previous, sort: value, page: 1 }) });
  const updatePage = (value: number) =>
    void navigate({ search: (previous) => ({ ...previous, page: value }) });

  return (
    <ShopShell>
      <section className="content-width page-intro">
        <div className="breadcrumbs">
          <Link to="/">Home</Link>
          <span>/</span>
          <span>{category.name}</span>
        </div>
        <span className="eyebrow">The Global Ark Resources collection</span>
        <h1>{category.name}</h1>
        <p>{category.description}</p>
      </section>
      <section className="content-width browse-body">
        <div className="browse-controls">
          <div className="filter-row" aria-label="Filter by availability">
            <span className="filter-label">
              <SlidersHorizontal size={13} /> Availability
            </span>
            {["all", "available", "sold"].map((value) => (
              <button
                key={value}
                className={`filter-chip ${availability === value ? "is-active" : ""}`}
                type="button"
                onClick={() => updateAvailability(value)}
              >
                {value === "all" ? "All" : value === "available" ? "Available" : "Sold"}
              </button>
            ))}
          </div>
          <div className="sort-controls" aria-label="Sort by price">
            <button
              type="button"
              className={`filter-chip ${sort === "low" ? "is-active" : ""}`}
              onClick={() => updateSort("low")}
            >
              <ArrowUpNarrowWide size={14} /> Price: low to high
            </button>
            <button
              type="button"
              className={`filter-chip ${sort === "high" ? "is-active" : ""}`}
              onClick={() => updateSort("high")}
            >
              <ArrowDownWideNarrow size={14} /> Price: high to low
            </button>
          </div>
        </div>
        <p className="browse-count">
          Showing {visible.length === 0 ? 0 : (activePage - 1) * perPage + 1}–
          {Math.min(activePage * perPage, visible.length)} of {visible.length}{" "}
          {category.name.toLowerCase()} finds
        </p>
        {pagedProducts.length ? (
          <ProductGrid
            products={pagedProducts}
            categories={categories.filter((item) => !item.hidden)}
          />
        ) : (
          <div className="empty-state">
            <div className="empty-state-icon">
              <SlidersHorizontal size={22} />
            </div>
            <h2>No finds here just yet</h2>
            <p>Try a different availability filter or browse another collection.</p>
            <button className="button-secondary" onClick={() => updateAvailability("all")}>
              Clear filters
            </button>
          </div>
        )}
        {pages > 1 && (
          <nav className="pagination" aria-label="Pagination">
            <button
              type="button"
              aria-label="Previous page"
              disabled={activePage <= 1}
              onClick={() => updatePage(activePage - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            {Array.from({ length: pages }, (_, index) => index + 1).map((pageNumber) => (
              <button
                key={pageNumber}
                type="button"
                className={pageNumber === activePage ? "current" : ""}
                onClick={() => updatePage(pageNumber)}
              >
                {pageNumber}
              </button>
            ))}
            <button
              type="button"
              aria-label="Next page"
              disabled={activePage >= pages}
              onClick={() => updatePage(activePage + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </nav>
        )}
      </section>
    </ShopShell>
  );
}
