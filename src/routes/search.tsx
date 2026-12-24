import { ArrowRight, ArrowUpDown, Search as SearchIcon, SlidersHorizontal, X } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { z } from "zod";

import { ProductGrid, ShopShell } from "@/components/eshop/ShopLayout";
import { getPublicProducts } from "@/lib/catalog";
import { useStore } from "@/lib/store";

const sortSchema = z.enum(["featured", "newest", "price-asc", "price-desc"]).optional();
type SortOption = NonNullable<z.infer<typeof sortSchema>>;

export const Route = createFileRoute("/search")({
  validateSearch: z.object({
    q: z.string().optional(),
    category: z.string().optional(),
    availability: z.string().optional(),
    sort: sortSchema,
  }),
  component: SearchPage,
  head: () => ({
    meta: [
      { title: "Search the collection | Global Ark Resources" },
      {
        name: "description",
        content:
          "Search the Global Ark Resources collection and filter products by category and availability.",
      },
      { property: "og:title", content: "Search the collection | Global Ark Resources" },
      {
        property: "og:description",
        content: "Find products from Global Ark Resources and enquire directly with the team.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function SearchPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { categories, products } = useStore();
  const [query, setQuery] = useState(search.q ?? "");

  useEffect(() => {
    setQuery(search.q ?? "");
  }, [search.q]);

  const categoryFilter = search.category ?? "all";
  const availability = search.availability ?? "all";
  const sort: SortOption = search.sort ?? "featured";
  const publicCategories = useMemo(
    () =>
      categories.filter((category) => !category.hidden).sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );
  const publicProducts = useMemo(
    () => getPublicProducts(products, categories),
    [products, categories],
  );
  const normalizedQuery = query.trim().toLowerCase();

  const visible = useMemo(() => {
    const filtered = publicProducts.filter((product) => {
      const category = categories.find((item) => item.id === product.categoryId);
      const matchesText =
        !normalizedQuery ||
        `${product.name} ${product.description} ${category?.name ?? ""}`
          .toLowerCase()
          .includes(normalizedQuery);
      const matchesCategory = categoryFilter === "all" || product.categoryId === categoryFilter;
      const matchesAvailability = availability === "all" || product.status === availability;
      return matchesText && matchesCategory && matchesAvailability;
    });

    return [...filtered].sort((a, b) => {
      if (sort === "newest") return b.createdAt - a.createdAt;
      if (sort === "price-asc") {
        return (a.price ?? Number.MAX_SAFE_INTEGER) - (b.price ?? Number.MAX_SAFE_INTEGER);
      }
      if (sort === "price-desc") {
        return (b.price ?? Number.NEGATIVE_INFINITY) - (a.price ?? Number.NEGATIVE_INFINITY);
      }
      // "featured": featured items first, then newest
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.createdAt - a.createdAt;
    });
  }, [publicProducts, categories, normalizedQuery, categoryFilter, availability, sort]);

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void navigate({
      search: (previous) => ({
        ...previous,
        q: query.trim(),
        category: previous.category ?? "all",
        availability: previous.availability ?? "all",
      }),
    });
  };

  const updateFilters = (
    nextCategory: string,
    nextAvailability: string,
    nextSort: SortOption = sort,
  ) =>
    void navigate({
      search: (previous) => ({
        ...previous,
        q: query.trim() || undefined,
        category: nextCategory,
        availability: nextAvailability,
        sort: nextSort,
      }),
    });

  const clearAll = () => {
    setQuery("");
    void navigate({ search: { q: "", category: "all", availability: "all", sort: "featured" } });
  };

  const hasActiveFilters =
    Boolean(normalizedQuery) || categoryFilter !== "all" || availability !== "all";

  return (
    <ShopShell initialQuery={search.q ?? ""}>
      <section className="content-width page-intro search-intro">
        <div className="breadcrumbs">
          <Link to="/">Home</Link>
          <span>/</span>
          <span>Search</span>
        </div>
        <span className="eyebrow">Find something lovely</span>
        <h1>{normalizedQuery ? `Results for “${query.trim()}”` : "Explore the collection"}</h1>
        <p>
          Search products by name or description, then narrow the collection by category and
          availability.
        </p>
      </section>

      <section className="content-width browse-body">
        <form className="search-page-form" onSubmit={submitSearch} role="search">
          <div className="search-box">
            <SearchIcon size={17} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search the collection"
              placeholder="Search products by name, category or description…"
            />
            {query && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear search text"
                onClick={() => {
                  setQuery("");
                  void navigate({ search: (previous) => ({ ...previous, q: "" }) });
                }}
              >
                <X size={15} />
              </button>
            )}
            <button type="submit" className="search-submit-btn" aria-label="Search collection">
              <ArrowRight size={17} />
            </button>
          </div>
        </form>

        <div className="search-toolbar">
          <div className="search-filter-groups">
            <div className="filter-row" aria-label="Filter by category">
              <span className="filter-label">
                <SlidersHorizontal size={13} aria-hidden="true" /> Category
              </span>
              <button
                type="button"
                className={`filter-chip ${categoryFilter === "all" ? "is-active" : ""}`}
                aria-pressed={categoryFilter === "all"}
                onClick={() => updateFilters("all", availability)}
              >
                All
              </button>
              {publicCategories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className={`filter-chip ${categoryFilter === category.id ? "is-active" : ""}`}
                  aria-pressed={categoryFilter === category.id}
                  onClick={() => updateFilters(category.id, availability)}
                >
                  {category.name}
                </button>
              ))}
            </div>

            <div className="filter-row" aria-label="Filter by availability">
              <span className="filter-label">Availability</span>
              {(["all", "available", "sold"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`filter-chip ${availability === value ? "is-active" : ""}`}
                  aria-pressed={availability === value}
                  onClick={() => updateFilters(categoryFilter, value)}
                >
                  {value === "all" ? "All" : value === "available" ? "Available" : "Sold"}
                </button>
              ))}
            </div>
          </div>

          <div className="search-meta-bar">
            <p className="browse-count" aria-live="polite">
              <strong>{visible.length}</strong> {visible.length === 1 ? "find" : "finds"} to explore
              {hasActiveFilters && (
                <button type="button" className="clear-filters-link" onClick={clearAll}>
                  Clear filters
                </button>
              )}
            </p>
            <label className="sort-select-wrap">
              <ArrowUpDown size={13} aria-hidden="true" />
              <span className="sr-only">Sort products</span>
              <select
                className="sort-select"
                aria-label="Sort products"
                value={sort}
                onChange={(event) =>
                  updateFilters(categoryFilter, availability, event.target.value as SortOption)
                }
              >
                <option value="featured">Sort: Featured</option>
                <option value="newest">Sort: Newest</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
            </label>
          </div>
        </div>

        {visible.length ? (
          <ProductGrid products={visible} categories={publicCategories} />
        ) : (
          <div className="empty-state">
            <div className="empty-state-icon">
              <SearchIcon size={22} />
            </div>
            <h2>No finds matched that search</h2>
            <p>Try a broader search, another category or clear the filters.</p>
            <button type="button" className="button-secondary" onClick={clearAll}>
              Clear search and filters
            </button>
          </div>
        )}
      </section>
    </ShopShell>
  );
}
