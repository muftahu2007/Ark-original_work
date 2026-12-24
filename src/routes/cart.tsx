import { ArrowRight, Lock, MessageCircle, ShoppingCart, Trash2, TriangleAlert } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";

import { ShopShell } from "@/components/eshop/ShopLayout";
import { useCart } from "@/lib/cart";
import { cartEnquiryUrl, formatNaira, getPublicProducts, resolveCart } from "@/lib/catalog";
import { useCustomerAuth } from "@/lib/customer-auth";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/cart")({
  component: CartPage,
  head: () => ({
    meta: [
      { title: "Selected items | Global Ark Resources" },
      {
        name: "description",
        content:
          "Review your selected items and send one WhatsApp enquiry to Global Ark Resources.",
      },
      { property: "og:title", content: "Selected items | Global Ark Resources" },
      {
        property: "og:description",
        content: "Review your selected items and enquire about them all in one WhatsApp message.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
});

function CartPage() {
  const { items, ready, remove } = useCart();
  const { user, openAuthDialog } = useCustomerAuth();
  const { categories, products, settings } = useStore();
  const whatsappAvailable = Boolean(settings.whatsappNumber.replace(/\D/g, ""));
  const lines = resolveCart(items, getPublicProducts(products, categories));
  const categoryById = new Map(categories.map((category) => [category.id, category.name]));
  const availableProducts = lines.flatMap((line) =>
    line.available && line.product ? [line.product] : [],
  );
  const unavailableCount = lines.length - availableProducts.length;
  const openWhatsApp = () => {
    const href = cartEnquiryUrl(availableProducts, settings);
    if (href) window.open(href, "_blank", "noopener,noreferrer");
  };
  const sendEnquiry = () => {
    if (!user) {
      openAuthDialog("signin", openWhatsApp);
      return;
    }
    openWhatsApp();
  };

  return (
    <ShopShell>
      <section className="content-width page-intro search-intro">
        <div className="breadcrumbs">
          <Link to="/">Home</Link>
          <span>/</span>
          <span>Selected items</span>
        </div>
        <span className="eyebrow">WhatsApp enquiry</span>
        <h1>Your selected items</h1>
        <p>Review the products you’ve chosen, then send one WhatsApp enquiry to our team.</p>
      </section>
      <section className="content-width browse-body cart-body">
        {!ready ? (
          <p className="browse-count">Loading your selected items…</p>
        ) : lines.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <ShoppingCart size={22} />
            </div>
            <h2>No items selected yet</h2>
            <p>Tap “Add to cart” on any available product to build your enquiry list.</p>
            <Link className="button-primary" to="/search">
              Browse the collection <ArrowRight size={16} />
            </Link>
          </div>
        ) : (
          <>
            <p className="browse-count cart-count-heading" aria-live="polite">
              <strong>{lines.length}</strong>{" "}
              {lines.length === 1 ? "selected item" : "selected items"}
              {availableProducts.length !== lines.length &&
                ` · ${availableProducts.length} available`}
            </p>
            <ul className="cart-list" aria-label="Your selected items">
              {lines.map(({ item, product, available }) => (
                <li key={item.id} className={`cart-row ${available ? "" : "is-unavailable"}`}>
                  <div className="cart-row-image">
                    {product?.mainImage ? (
                      <img src={product.mainImage} alt={product.name} loading="lazy" />
                    ) : (
                      <span className="product-image-placeholder" aria-hidden="true" />
                    )}
                  </div>
                  <div className="cart-row-copy">
                    {product && (
                      <span className="cart-row-category">
                        {categoryById.get(product.categoryId) ?? "Collection"}
                      </span>
                    )}
                    {product ? (
                      <Link className="cart-row-name" to="/product/$id" params={{ id: product.id }}>
                        {product.name}
                      </Link>
                    ) : (
                      <span className="cart-row-name">{item.name}</span>
                    )}
                    {available && product ? (
                      <span className="cart-row-price">{formatNaira(product.price)}</span>
                    ) : (
                      <span className="cart-row-flag">
                        <TriangleAlert size={13} aria-hidden="true" /> No longer available
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="icon-action cart-remove-btn"
                    aria-label={`Remove ${item.name}`}
                    onClick={() => remove(item.id)}
                  >
                    <Trash2 size={14} /> Remove
                  </button>
                </li>
              ))}
            </ul>
            <div className="cart-summary">
              {unavailableCount > 0 && (
                <p className="inline-alert" role="status">
                  {unavailableCount === 1
                    ? "1 item is no longer available and"
                    : `${unavailableCount} items are no longer available and`}{" "}
                  will be left out of your enquiry.
                </p>
              )}
              {!user && (
                <div className="cart-auth-gate" role="status">
                  <p>
                    <Lock size={14} aria-hidden="true" /> Sign in to continue your enquiry.
                  </p>
                  <div className="cart-auth-actions">
                    <button
                      type="button"
                      className="button-secondary"
                      onClick={() => openAuthDialog("signin", openWhatsApp)}
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      className="button-primary"
                      onClick={() => openAuthDialog("signup", openWhatsApp)}
                    >
                      Create account
                    </button>
                  </div>
                </div>
              )}
              <button
                type="button"
                className="whatsapp-button"
                disabled={availableProducts.length === 0 || !whatsappAvailable}
                onClick={sendEnquiry}
              >
                <MessageCircle size={18} />{" "}
                {user
                  ? `Send enquiry via WhatsApp (${availableProducts.length})`
                  : `Sign in to send enquiry (${availableProducts.length})`}
              </button>
              <p className="detail-helper">
                {whatsappAvailable
                  ? "We’ll send each selected product’s name and price directly to our team on WhatsApp."
                  : "WhatsApp contact details will appear when the store settings are added."}
              </p>
            </div>
          </>
        )}
      </section>
    </ShopShell>
  );
}
