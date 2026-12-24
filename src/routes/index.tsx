import {
  ArrowRight,
  BadgeCheck,
  Building2,
  ChefHat,
  MessageCircle,
  PackageCheck,
  Pause,
  Play,
  Sparkles,
  Truck,
} from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { CategoryTile, Eyebrow, ProductGrid, ShopShell } from "@/components/eshop/ShopLayout";
import { generalChatUrl, getPublicProducts } from "@/lib/catalog";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/")({
  component: HomePage,
  head: () => ({
    meta: [
      { title: "Global Ark Resources | Quality for Everyday Living" },
      {
        name: "description",
        content:
          "Premium products and dependable sourcing solutions for individuals and businesses.",
      },
      { property: "og:title", content: "Global Ark Resources | Quality for Everyday Living" },
      {
        property: "og:description",
        content:
          "Premium products and dependable sourcing solutions for individuals and businesses.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function HomePage() {
  const { categories, products, settings } = useStore();
  const heroVideoRef = useRef<HTMLVideoElement>(null);
  const heroVideoPausedByUser = useRef(false);
  const [heroVideoPlaying, setHeroVideoPlaying] = useState(false);

  useEffect(() => {
    const video = heroVideoRef.current;
    if (!video) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPlayback = () => {
      if (motionPreference.matches) {
        video.pause();
        return;
      }
      if (!heroVideoPausedByUser.current) void video.play().catch(() => undefined);
    };
    const handlePlay = () => setHeroVideoPlaying(true);
    const handlePause = () => setHeroVideoPlaying(false);

    video.addEventListener("play", handlePlay);
    video.addEventListener("pause", handlePause);
    motionPreference.addEventListener("change", syncPlayback);
    syncPlayback();

    return () => {
      motionPreference.removeEventListener("change", syncPlayback);
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("pause", handlePause);
      video.pause();
    };
  }, []);

  const toggleHeroVideo = () => {
    const video = heroVideoRef.current;
    if (!video) return;
    if (video.paused) {
      heroVideoPausedByUser.current = false;
      void video.play().catch(() => undefined);
    } else {
      heroVideoPausedByUser.current = true;
      video.pause();
    }
  };

  const whatsappAvailable = Boolean(settings.whatsappNumber.replace(/\D/g, ""));
  const contactHref = whatsappAvailable
    ? generalChatUrl(settings)
    : settings.email
      ? `mailto:${settings.email}`
      : null;
  const contactLabel = whatsappAvailable
    ? "Contact Our Team"
    : settings.email
      ? "Email Our Team"
      : "Contact details are being added";
  const publicProducts = getPublicProducts(products, categories);
  const visibleCategories = categories
    .filter((category) => !category.hidden)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const featuredProducts = publicProducts.filter((product) => product.featured).slice(0, 4);
  const featuredIds = new Set(featuredProducts.map((product) => product.id));
  const recentProducts = [...publicProducts]
    .sort((a, b) => b.createdAt - a.createdAt)
    .filter((product) => !featuredIds.has(product.id))
    .slice(0, 4);

  return (
    <ShopShell>
      <section className="hero">
        <div className="content-width hero-grid">
          <div className="hero-copy">
            <Eyebrow>GLOBAL ARK RESOURCES</Eyebrow>
            <h1>
              Discover Quality.
              <br />
              <span>Experience Excellence.</span>
            </h1>
            <p>
              Premium products and dependable sourcing solutions for individuals and businesses.
            </p>
            <div className="hero-actions">
              <Link className="button-primary" to="/search">
                Explore Our Collection <ArrowRight size={16} />
              </Link>
              <Link className="button-secondary" to="/" hash="business-solutions">
                Business Enquiries
              </Link>
            </div>
            <div className="hero-note">
              <BadgeCheck size={16} /> Quality for Everyday Living. Excellence for Business.
            </div>
          </div>
          <div className="hero-art">
            <div className="hero-image-wrap">
              <video
                ref={heroVideoRef}
                className="hero-background-video"
                muted
                loop
                playsInline
                preload="metadata"
                poster="/images/global-ark-hero-poster.webp"
                aria-hidden="true"
                tabIndex={-1}
              >
                <source src="/videos/global-ark-hero-loop.mp4" type="video/mp4" />
              </video>
              <button
                className="hero-video-toggle"
                type="button"
                aria-label={heroVideoPlaying ? "Pause background video" : "Play background video"}
                onClick={toggleHeroVideo}
              >
                {heroVideoPlaying ? (
                  <Pause size={16} aria-hidden="true" />
                ) : (
                  <Play size={16} aria-hidden="true" />
                )}
              </button>
              <div className="hero-image-caption">
                <div>
                  <span>GLOBAL ARK RESOURCES</span>
                  <strong>Thoughtful discovery</strong>
                </div>
              </div>
            </div>
            <span className="hero-stamp">Everyday living · Business sourcing</span>
          </div>
        </div>
      </section>

      <div className="content-width trust-strip" aria-label="What Global Ark Resources offers">
        <div className="trust-item">
          <PackageCheck size={19} />
          <span>Quality-focused product selection</span>
        </div>
        <div className="trust-item">
          <MessageCircle size={19} />
          <span>Direct, personal enquiries</span>
        </div>
        <div className="trust-item">
          <Building2 size={19} />
          <span>For individuals and businesses</span>
        </div>
      </div>

      <section className="section category-section" aria-labelledby="category-heading">
        <div className="content-width">
          <div className="section-heading">
            <div>
              <span className="eyebrow">A world of useful finds</span>
              <h2 id="category-heading">Explore by category</h2>
            </div>
            <Link className="text-link" to="/search">
              See the collection <ArrowRight size={15} />
            </Link>
          </div>
          {visibleCategories.length > 0 ? (
            <div className="category-grid">
              {visibleCategories.map((category) => (
                <CategoryTile key={category.id} category={category} />
              ))}
            </div>
          ) : (
            <div className="collection-empty category-empty">
              <Sparkles size={20} aria-hidden="true" />
              <div>
                <strong>Our collections are being prepared.</strong>
                <p>When the original catalogue is connected, its categories will appear here.</p>
              </div>
              <Link className="text-link" to="/search">
                Browse the collection <ArrowRight size={15} />
              </Link>
            </div>
          )}
        </div>
      </section>

      {featuredProducts.length > 0 && (
        <section className="section featured-section" aria-labelledby="featured-heading">
          <div className="content-width">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Selected with care</span>
                <h2 id="featured-heading">Featured products</h2>
              </div>
              <Link className="text-link" to="/search">
                View all products <ArrowRight size={15} />
              </Link>
            </div>
            <ProductGrid products={featuredProducts} categories={visibleCategories} />
          </div>
        </section>
      )}

      {recentProducts.length > 0 && (
        <section className="section recent-section" aria-labelledby="arrival-heading">
          <div className="content-width">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Fresh to the collection</span>
                <h2 id="arrival-heading">New arrivals</h2>
              </div>
              <Link className="text-link" to="/search">
                Explore all products <ArrowRight size={15} />
              </Link>
            </div>
            <ProductGrid products={recentProducts} categories={visibleCategories} />
          </div>
        </section>
      )}

      <section className="section values-section" aria-labelledby="values-heading">
        <div className="content-width">
          <div className="values-intro">
            <span className="eyebrow">The Global Ark difference</span>
            <h2 id="values-heading">
              Thoughtful choices.
              <br />
              <em>Personal service.</em>
            </h2>
          </div>
          <div className="values-grid">
            <article className="value-card">
              <span className="value-index">01</span>
              <PackageCheck size={23} />
              <h3>Quality, considered</h3>
              <p>A quality-focused approach to the products and essentials we present.</p>
            </article>
            <article className="value-card">
              <span className="value-index">02</span>
              <Sparkles size={23} />
              <h3>Easy to explore</h3>
              <p>Browse a clear, multi-category collection and find what suits your needs.</p>
            </article>
            <article className="value-card">
              <span className="value-index">03</span>
              <MessageCircle size={23} />
              <h3>Here to talk</h3>
              <p>Get in touch directly with our team to ask about products and availability.</p>
            </article>
            <article className="value-card">
              <span className="value-index">04</span>
              <Building2 size={23} />
              <h3>Personal or business</h3>
              <p>One place to explore everyday essentials or discuss business supply needs.</p>
            </article>
          </div>
        </div>
      </section>

      <section
        className="business-section"
        id="business-solutions"
        aria-labelledby="business-heading"
      >
        <div className="content-width business-grid">
          <div
            className="business-image-panel"
            role="img"
            aria-label="Business sourcing and supply"
          >
            <img
              className="business-sourcing-photo"
              src="/images/global-ark-sourcing.webp"
              alt="Colleagues reviewing home and office product samples"
              loading="lazy"
            />
            <div className="business-image-decoration">
              <Truck size={30} />
              <span>
                GLOBAL ARK
                <br />
                BUSINESS SOLUTIONS
              </span>
            </div>
            <div className="business-image-caption">
              Quality for everyday living.
              <br />
              <strong>Excellence for business.</strong>
            </div>
          </div>
          <div className="business-copy">
            <span className="eyebrow">Corporate &amp; bulk sourcing</span>
            <h2 id="business-heading">
              Your Business.
              <br />
              <em>Our Sourcing Expertise.</em>
            </h2>
            <p>
              Distinct from our everyday retail catalogue, our sourcing desk supports organizations
              with bulk procurement, vendor verification, and tailored supply.
            </p>
            <div className="business-offerings">
              <div>
                <PackageCheck size={18} />
                <span>Bulk supply &amp; corporate procurement</span>
              </div>
              <div>
                <Truck size={18} />
                <span>Specialized product sourcing on request</span>
              </div>
              <div>
                <ChefHat size={18} />
                <span>Hospitality, office &amp; workplace essentials</span>
              </div>
            </div>
            {contactHref ? (
              <a
                className="button-secondary"
                href={contactHref}
                target={whatsappAvailable ? "_blank" : undefined}
                rel={whatsappAvailable ? "noreferrer" : undefined}
              >
                {contactLabel} <ArrowRight size={16} />
              </a>
            ) : (
              <span className="contact-details-pending" role="status">
                {contactLabel}
              </span>
            )}
          </div>
        </div>
      </section>

      <section className="content-width section contact-section">
        <div className="cta-band">
          <div>
            <span className="eyebrow">A helpful conversation starts here</span>
            <h2>Let’s Help You Find What You Need.</h2>
            <p>Tell us what you’re looking for. We’ll take it from there.</p>
          </div>
          {whatsappAvailable ? (
            <a
              className="button-secondary"
              href={generalChatUrl(settings)}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle size={17} /> Chat on WhatsApp
            </a>
          ) : settings.email ? (
            <a className="button-secondary" href={`mailto:${settings.email}`}>
              Email Global Ark <ArrowRight size={16} />
            </a>
          ) : (
            <span className="contact-details-pending" role="status">
              Contact details are being added
            </span>
          )}
        </div>
      </section>
    </ShopShell>
  );
}
