import { ArrowLeft, ChevronRight, MessageCircle, ShieldCheck } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import {
  AddToCartButton,
  NotAvailableState,
  ProductGrid,
  ShopShell,
} from "@/components/eshop/ShopLayout";
import { formatNaira, getPublicProducts, productEnquiryUrl } from "@/lib/catalog";
import { useCustomerAuth } from "@/lib/customer-auth";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/product/$id")({
  component: ProductPage,
  head: ({ params }) => ({
    meta: [
      { title: "Product details | Global Ark Resources" },
      {
        name: "description",
        content:
          "View product details and ask Global Ark Resources about availability on WhatsApp.",
      },
      { property: "og:title", content: "Product details | Global Ark Resources" },
      { property: "og:description", content: "Explore product details from Global Ark Resources." },
      { property: "og:type", content: "product" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "product:id", content: params.id },
    ],
  }),
});

function ProductPage() {
  const { id } = Route.useParams();
  const { user, openAuthDialog } = useCustomerAuth();
  const { categories, products, settings } = useStore();
  const whatsappAvailable = Boolean(settings.whatsappNumber.replace(/\D/g, ""));
  const product = products.find((item) => item.id === id);
  const category = product ? categories.find((item) => item.id === product.categoryId) : undefined;
  const relatedProducts = product
    ? getPublicProducts(products, categories)
        .filter((item) => item.id !== product.id && item.categoryId === product.categoryId)
        .slice(0, 4)
    : [];
  const [activeImage, setActiveImage] = useState(0);
  if (!product || product.status === "hidden" || !category || category.hidden) {
    return (
      <ShopShell>
        <NotAvailableState
          title="This product isn't available"
          message="It may have moved on or been removed from the collection. Browse the latest finds instead."
        />
      </ShopShell>
    );
  }

  const image = product.images[activeImage] ?? product.mainImage;
  const openWhatsApp = () => {
    const currentHref = productEnquiryUrl(product, settings);
    if (currentHref) window.open(currentHref, "_blank", "noopener,noreferrer");
  };
  const enquire = () => {
    if (!user) {
      openAuthDialog("signin", openWhatsApp);
      return;
    }
    openWhatsApp();
  };

  return (
    <ShopShell>
      <section className="content-width page-intro product-breadcrumb">
        <div className="breadcrumbs">
          <Link to="/">Home</Link>
          <ChevronRight size={13} />
          <Link to="/category/$slug" params={{ slug: category.slug }}>
            {category.name}
          </Link>
          <ChevronRight size={13} />
          <span>{product.name}</span>
        </div>
      </section>
      <section className="content-width detail-layout">
        <div>
          <div className="gallery-main">
            {image ? (
              <img src={image} alt={product.name} fetchPriority="high" />
            ) : (
              <span className="product-image-placeholder" aria-hidden="true" />
            )}
          </div>
          {product.images.length > 1 && (
            <div className="gallery-thumbs" aria-label="Product images">
              {product.images.slice(0, 8).map((src, index) => (
                <button
                  key={`${src}-${index}`}
                  type="button"
                  className={`gallery-thumb ${activeImage === index ? "is-active" : ""}`}
                  aria-label={`Show image ${index + 1}`}
                  onClick={() => setActiveImage(index)}
                >
                  <img src={src} alt={`${product.name}, view ${index + 1}`} loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="detail-copy">
          <span className="product-category-label">{category.name}</span>
          <h1>{product.name}</h1>
          {product.status === "sold" ? (
            <div className="detail-status">
              <span className="status-pill status-sold">Sold</span>
            </div>
          ) : (
            <div className="detail-status">
              <span className="status-pill status-available">
                <span aria-hidden="true">●</span> Available
              </span>
            </div>
          )}
          <p className="detail-price">{formatNaira(product.price)}</p>
          <p>{product.description}</p>
          <div className="details-panel">
            {category.fields.map((field) => {
              const value = product.details[field.label];
              return value ? (
                <div className="detail-row" key={field.id}>
                  <span>{field.label}</span>
                  <strong>{value}</strong>
                </div>
              ) : null;
            })}
          </div>
          {product.status === "available" ? (
            <>
              <div className={`detail-actions ${whatsappAvailable ? "" : "single-action"}`}>
                <AddToCartButton product={product} />
                {whatsappAvailable && (
                  <button type="button" className="whatsapp-button" onClick={enquire}>
                    <MessageCircle size={18} /> Enquire on WhatsApp
                  </button>
                )}
              </div>
              <p className="detail-helper">
                {whatsappAvailable
                  ? "Add it to your cart to ask about several finds at once, or message us about this one now."
                  : "Business contact details will appear here when the original store settings are added."}
              </p>
            </>
          ) : (
            <div className="sold-detail-note">
              <ShieldCheck size={17} />
              <span>
                This item has been marked sold. Contact details for similar finds will appear when
                the original store settings are added.
              </span>
            </div>
          )}
          <Link className="back-link" to="/category/$slug" params={{ slug: category.slug }}>
            <ArrowLeft size={15} /> Back to {category.name}
          </Link>
        </div>
      </section>
      {relatedProducts.length > 0 && (
        <section
          className="section recent-section related-section"
          aria-labelledby="related-heading"
        >
          <div className="content-width">
            <div className="section-heading">
              <div>
                <span className="eyebrow">From the same collection</span>
                <h2 id="related-heading">You may also like</h2>
              </div>
            </div>
            <ProductGrid
              products={relatedProducts}
              categories={categories.filter((item) => !item.hidden)}
            />
          </div>
        </section>
      )}
    </ShopShell>
  );
}
