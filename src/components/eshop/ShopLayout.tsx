import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Images,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Sun,
  User,
} from "lucide-react";
import { Link } from "@tanstack/react-router";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useCart } from "@/lib/cart";
import { getClientAppSurface } from "@/lib/app-surface";
import { formatNaira, generalChatUrl } from "@/lib/catalog";
import { useCustomerAuth } from "@/lib/customer-auth";
import { useStore, type Category, type Product } from "@/lib/store";
import { useTheme } from "@/lib/theme";

export function BrandWordmark() {
  const { settings } = useStore();
  const businessName = settings.businessName.trim() || "GLOBAL ARK RESOURCES";
  return (
    <Link to="/" className="brand-wordmark" aria-label={`${businessName} home`}>
      {businessName}
    </Link>
  );
}

export function SiteHeader({ initialQuery: _initialQuery }: { initialQuery?: string | undefined }) {
  const { categories, settings } = useStore();
  const { user, openAuthDialog, signOut } = useCustomerAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const visibleCategories = categories
    .filter((category) => !category.hidden)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const hasWhatsapp = Boolean(settings.whatsappNumber.replace(/\D/g, ""));

  return (
    <>
      <div className="top-note">Quality for Everyday Living. Excellence for Business.</div>
      <header className="site-header">
        <div className="content-width header-top">
          <BrandWordmark />
          <div className="header-actions">
            <ThemeToggleButton />
            <Link className="header-search-link" to="/search" aria-label="Search the collection">
              <Search size={18} aria-hidden="true" />
            </Link>
            <div className="header-account-desktop">
              <AccountLink />
            </div>
            <CartLink />
            <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
              <SheetTrigger asChild>
                <button
                  type="button"
                  className="mobile-menu-button"
                  aria-label="Open navigation menu"
                >
                  <Menu size={19} aria-hidden="true" />
                </button>
              </SheetTrigger>
              <SheetContent side="right" className="mobile-nav-drawer">
                <SheetHeader className="mobile-nav-header">
                  <SheetTitle className="mobile-nav-title">Explore Global Ark</SheetTitle>
                </SheetHeader>
                <nav className="mobile-nav-links" aria-label="Mobile navigation">
                  <Link
                    className="mobile-nav-link mobile-nav-primary"
                    to="/search"
                    onClick={() => setDrawerOpen(false)}
                  >
                    <Search size={16} aria-hidden="true" /> Search &amp; explore all
                  </Link>
                  <Link
                    className="mobile-nav-link mobile-nav-business"
                    to="/"
                    hash="business-solutions"
                    onClick={() => setDrawerOpen(false)}
                  >
                    Business solutions <ArrowUpRight size={15} aria-hidden="true" />
                  </Link>
                  {visibleCategories.length > 0 && (
                    <div className="mobile-nav-section">
                      <span className="mobile-nav-label">Categories</span>
                      {visibleCategories.map((category) => (
                        <Link
                          key={category.id}
                          className="mobile-nav-link"
                          to="/category/$slug"
                          params={{ slug: category.slug }}
                          onClick={() => setDrawerOpen(false)}
                        >
                          {category.name}
                        </Link>
                      ))}
                    </div>
                  )}
                  <div className="mobile-nav-section">
                    <span className="mobile-nav-label">Account &amp; Support</span>
                    {user ? (
                      <>
                        <span className="mobile-nav-email">{user.email ?? "Signed in"}</span>
                        <button
                          type="button"
                          className="mobile-nav-link mobile-nav-btn"
                          onClick={() => {
                            setDrawerOpen(false);
                            void signOut();
                          }}
                        >
                          <LogOut size={15} aria-hidden="true" /> Sign out
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="mobile-nav-link mobile-nav-btn"
                        onClick={() => {
                          setDrawerOpen(false);
                          openAuthDialog("signin");
                        }}
                      >
                        <User size={15} aria-hidden="true" /> Sign in / Create account
                      </button>
                    )}
                    {hasWhatsapp && (
                      <a
                        className="mobile-nav-link"
                        href={generalChatUrl(settings)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => setDrawerOpen(false)}
                      >
                        <MessageCircle size={15} aria-hidden="true" /> Chat on WhatsApp
                      </a>
                    )}
                  </div>
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
        <div className="header-bottom">
          <nav className="content-width category-nav" aria-label="Primary navigation">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="nav-link nav-explore-trigger">
                  Explore <ChevronDown size={14} aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="explore-dropdown">
                <DropdownMenuItem asChild>
                  <Link to="/search" className="explore-dropdown-all">
                    All products <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </DropdownMenuItem>
                {visibleCategories.length > 0 && <DropdownMenuSeparator />}
                {visibleCategories.map((category) => (
                  <DropdownMenuItem key={category.id} asChild>
                    <Link to="/category/$slug" params={{ slug: category.slug }}>
                      {category.name}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Link className="nav-link" to="/search">
              All products
            </Link>
            <Link className="nav-link nav-link-business" to="/" hash="business-solutions">
              Business solutions
            </Link>
          </nav>
        </div>
      </header>
    </>
  );
}

function ThemeToggleButton() {
  const { theme, toggleTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && theme === "dark";

  return (
    <button
      type="button"
      className="theme-toggle-button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {isDark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}

function AccountLink() {
  const { user, ready, openAuthDialog, signOut } = useCustomerAuth();
  if (!ready) return null;
  if (!user) {
    return (
      <button
        type="button"
        className="account-button"
        onClick={() => openAuthDialog("signin")}
        aria-label="Sign in"
      >
        <User size={16} aria-hidden="true" />
        <span>Sign in</span>
      </button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="account-icon-button" aria-label="Account menu">
          <User size={17} aria-hidden="true" />
          <ChevronDown size={13} aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="account-dropdown">
        <DropdownMenuLabel className="account-dropdown-label">
          <span className="account-dropdown-eyebrow">Signed in as</span>
          <span className="account-dropdown-email">{user.email ?? "Customer"}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()} className="account-dropdown-signout">
          <LogOut size={14} aria-hidden="true" />
          <span>Sign out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CartLink() {
  const { items } = useCart();
  return (
    <Link
      className="cart-link"
      to="/cart"
      aria-label={`Cart, ${items.length} ${items.length === 1 ? "item" : "items"}`}
    >
      <ShoppingCart size={19} aria-hidden="true" />
      <span className="cart-count" data-testid="cart-count">
        {items.length}
      </span>
    </Link>
  );
}

export function AddToCartButton({
  product,
  compact = false,
}: {
  product: Product;
  compact?: boolean;
}) {
  const { add, has } = useCart();
  const added = has(product.id);
  return (
    <button
      type="button"
      className={`cart-button ${compact ? "cart-button-compact" : ""} ${added ? "is-added" : ""}`}
      disabled={added}
      onClick={() => add({ id: product.id, name: product.name })}
    >
      {added ? (
        <>
          <Check size={compact ? 13 : 17} aria-hidden="true" /> Added
        </>
      ) : (
        <>
          <ShoppingCart size={compact ? 13 : 17} aria-hidden="true" /> Add to cart
        </>
      )}
    </button>
  );
}

export function SiteFooter() {
  const { settings } = useStore();
  return (
    <footer className="site-footer">
      <div className="content-width">
        <div className="footer-grid">
          <div className="footer-brand">
            <BrandWordmark />
            <p>{settings.description}</p>
          </div>
          <div>
            <h3>Explore</h3>
            <div className="footer-links">
              <Link to="/search">All products</Link>
              <Link to="/" hash="business-solutions">
                Business solutions
              </Link>
              <Link to="/cart">Selected items</Link>
              {getClientAppSurface() !== "storefront" && <Link to="/admin">Store management</Link>}
            </div>
          </div>
          <div>
            <h3>Get in touch</h3>
            <div className="footer-links">
              {settings.address && <span>{settings.address}</span>}
              {settings.email && <a href={`mailto:${settings.email}`}>{settings.email}</a>}
              {settings.whatsappNumber.replace(/\D/g, "") && (
                <a href={generalChatUrl(settings)} target="_blank" rel="noreferrer">
                  WhatsApp enquiries
                </a>
              )}
            </div>
          </div>
        </div>
        <div className="footer-bottom">
          <span>
            © {new Date().getFullYear()} {settings.businessName.trim() || "GLOBAL ARK RESOURCES"}.
            Product availability may change.
          </span>
        </div>
      </div>
    </footer>
  );
}

export function FloatingChat() {
  const { settings } = useStore();
  if (!settings.whatsappNumber.replace(/\D/g, "")) return null;
  return (
    <a
      className="floating-chat whatsapp-button"
      href={generalChatUrl(settings)}
      target="_blank"
      rel="noreferrer"
      aria-label="Chat with us on WhatsApp"
    >
      <MessageCircle size={17} aria-hidden="true" />
      <span className="floating-chat-label">Chat with us</span>
    </a>
  );
}

export function ShopShell({
  children,
  initialQuery,
}: {
  children: ReactNode;
  initialQuery?: string | undefined;
}) {
  return (
    <div className="shop-shell">
      <SiteHeader initialQuery={initialQuery} />
      <main>{children}</main>
      <SiteFooter />
      <FloatingChat />
    </div>
  );
}

export function CategoryTile({ category }: { category: Category }) {
  return (
    <Link className="category-tile" to="/category/$slug" params={{ slug: category.slug }}>
      {category.image ? (
        <img src={category.image} alt="" loading="lazy" />
      ) : (
        <span className="category-tile-placeholder" aria-hidden="true" />
      )}
      <span className="category-tile-shade" />
      <span className="category-tile-copy">
        <span>{category.description || "Explore this collection"}</span>
        <strong>{category.name}</strong>
        <span className="tile-arrow">
          <ArrowRight size={17} />
        </span>
      </span>
    </Link>
  );
}

export function ProductCard({
  product,
  category,
}: {
  product: Product;
  category?: Category | undefined;
}) {
  return (
    <article className="product-card">
      <div className="product-card-image">
        {product.mainImage ? (
          <img src={product.mainImage} alt={product.name} loading="lazy" />
        ) : (
          <span className="product-image-placeholder" aria-hidden="true" />
        )}
        {product.status === "sold" ? (
          <span className="product-badge sold-badge">Sold</span>
        ) : (
          <span className="product-badge available-badge">Available</span>
        )}
        {product.price === null && product.status === "available" && (
          <span className="product-badge contact-badge">Ask for price</span>
        )}
        {product.images.length > 1 && (
          <span className="photo-count-badge">
            <Images size={11} aria-hidden="true" /> {product.images.length} photos
          </span>
        )}
      </div>
      <div className="product-card-body">
        <span className="product-category-label">{category?.name ?? "Collection"}</span>
        <Link className="product-title" to="/product/$id" params={{ id: product.id }}>
          {product.name}
        </Link>
        <div className="product-card-bottom">
          {product.status === "sold" ? (
            <span className="sold-note">No longer available</span>
          ) : (
            <strong className="product-price">{formatNaira(product.price)}</strong>
          )}
          {product.status === "available" && <AddToCartButton product={product} compact />}
        </div>
        <span className="product-details-link" aria-hidden="true">
          View details <ArrowRight size={13} />
        </span>
      </div>
    </article>
  );
}

export function ProductGrid({
  products,
  categories,
}: {
  products: Product[];
  categories: Category[];
}) {
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  return (
    <div className="product-grid">
      {products.map((product) => (
        <ProductCard
          key={product.id}
          product={product}
          category={categoryById.get(product.categoryId)}
        />
      ))}
    </div>
  );
}

export function NotAvailableState({
  title = "This find is no longer available",
  message = "It may have moved on to a new home. Browse the latest finds instead.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="not-available-wrap">
      <div className="not-available-card">
        <div className="empty-state-icon">
          <ShieldCheck size={24} />
        </div>
        <span className="eyebrow">A quick update</span>
        <h1>{title}</h1>
        <p>{message}</p>
        <Link className="button-primary" to="/">
          Back to home <ArrowRight size={16} />
        </Link>
      </div>
    </div>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="eyebrow">
      <Sparkles size={13} aria-hidden="true" /> {children}
    </span>
  );
}
