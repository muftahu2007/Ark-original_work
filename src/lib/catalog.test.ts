import { describe, expect, it } from "vitest";

import {
  addToCart,
  canDeleteCategory,
  cartEnquiryUrl,
  generalChatUrl,
  getPublicProducts,
  photoProblem,
  productEnquiryUrl,
  resolveCart,
} from "./catalog";
import type { BusinessSettings, Category, Product } from "./store";

const visibleCategory: Category = {
  id: "cars",
  slug: "cars",
  name: "Cars",
  description: "Cars",
  image: "car.jpg",
  imagePath: "car.jpg",
  hidden: false,
  sortOrder: 0,
  fields: [],
};
const hiddenCategory: Category = {
  ...visibleCategory,
  id: "private",
  slug: "private",
  hidden: true,
};
const baseProduct: Product = {
  id: "car-1",
  categoryId: "cars",
  name: "Sample car",
  description: "A sample",
  price: 2500000,
  status: "available",
  images: ["car.jpg"],
  mainImage: "car.jpg",
  photos: [],
  details: {},
  createdAt: 1,
  featured: false,
};
const settings: BusinessSettings = {
  businessName: "Example",
  description: "Example shop",
  whatsappNumber: "+234 800 123 4567",
  enquiryGreeting: "Hello, I’m interested in",
  chatGreeting: "",
  address: "Lagos",
  email: "hello@example.com",
  homepageBanner: "Welcome",
};

describe("public catalogue rules", () => {
  it("keeps hidden products and products in hidden categories off public pages", () => {
    const products = [
      baseProduct,
      { ...baseProduct, id: "hidden-product", status: "hidden" as const },
      { ...baseProduct, id: "hidden-category-product", categoryId: "private" },
      { ...baseProduct, id: "sold-product", status: "sold" as const },
    ];

    expect(
      getPublicProducts(products, [visibleCategory, hiddenCategory]).map((product) => product.id),
    ).toEqual(["car-1", "sold-product"]);
  });

  it("blocks category deletion while any products still use it", () => {
    expect(canDeleteCategory("cars", [baseProduct])).toBe(false);
    expect(canDeleteCategory("clothing", [baseProduct])).toBe(true);
  });

  it("formats available product enquiries without site links and omits missing optional details", () => {
    const url = productEnquiryUrl(baseProduct, settings);
    expect(url).not.toBeNull();
    expect(url).toContain("https://wa.me/2348001234567?text=");
    const message = decodeURIComponent(url?.split("?text=")[1] ?? "");
    expect(message).toContain("Hello, I’m interested in");
    expect(message).toContain("Sample car");
    expect(message).toContain("- Price: ₦2,500,000");
    expect(message).toContain("- Quantity: 1");
    expect(message).not.toContain("https://shop.example");
    expect(message).not.toContain("Size:");
    expect(productEnquiryUrl({ ...baseProduct, status: "sold" }, settings)).toBeNull();
  });

  it("sends a complete greeting from the general chat button, to the number in settings", () => {
    const message = decodeURIComponent(generalChatUrl(settings).split("?text=")[1] ?? "");
    expect(generalChatUrl(settings)).toContain("https://wa.me/2348001234567?text=");
    expect(message).not.toMatch(/interested in\s*$/);
    expect(message.trim().endsWith(".")).toBe(true);
    expect(generalChatUrl({ ...settings, chatGreeting: "Hi, are you open today?" })).toContain(
      encodeURIComponent("Hi, are you open today?"),
    );
  });

  it("says Contact for price in enquiries for products without a price", () => {
    const url = productEnquiryUrl(
      { ...baseProduct, price: null },
      settings,
      "https://shop.example/product/car-1",
    );
    expect(decodeURIComponent(url ?? "")).toContain("Contact for price");
  });
});

describe("cart rules", () => {
  it("never adds the same product twice", () => {
    const once = addToCart([], { id: "car-1", name: "Sample car" });
    expect(addToCart(once, { id: "car-1", name: "Sample car" })).toHaveLength(1);
    expect(addToCart(once, { id: "car-2", name: "Other car" })).toHaveLength(2);
  });

  it("flags sold, hidden and removed items as unavailable", () => {
    const items = [
      { id: "car-1", name: "Sample car" },
      { id: "sold", name: "Sold car" },
      { id: "gone", name: "Gone car" },
    ];
    const lines = resolveCart(items, [baseProduct, { ...baseProduct, id: "sold", status: "sold" }]);
    expect(lines.map((line) => line.available)).toEqual([true, false, false]);
  });

  it("lists each available product's name and price without site links in one message", () => {
    const products = [
      baseProduct,
      {
        ...baseProduct,
        id: "car-2",
        name: "Second car",
        price: null,
        details: { Colour: "Black" },
      },
      { ...baseProduct, id: "sold", name: "Sold car", status: "sold" as const },
    ];
    const url = cartEnquiryUrl(products, settings);
    expect(url).toContain("https://wa.me/2348001234567?text=");
    const message = decodeURIComponent(url?.split("?text=")[1] ?? "");
    expect(message).toContain("1. Sample car\n- Price: ₦2,500,000\n- Quantity: 1");
    expect(message).toContain(
      "2. Second car\n- Price: Contact for price\n- Quantity: 1\n- Colour: Black",
    );
    expect(message).not.toContain("https://shop.example");
    expect(message).not.toContain("Sold car");
    expect(cartEnquiryUrl([], settings)).toBeNull();
  });
});

describe("photo rules", () => {
  it("accepts JPEG, PNG and WebP up to 5 MB only", () => {
    const mb = 1024 * 1024;
    expect(photoProblem({ name: "a.jpg", type: "image/jpeg", size: 5 * mb })).toBeNull();
    expect(photoProblem({ name: "a.png", type: "image/png", size: mb })).toBeNull();
    expect(photoProblem({ name: "a.webp", type: "image/webp", size: mb })).toBeNull();
    expect(photoProblem({ name: "a.gif", type: "image/gif", size: mb })).not.toBeNull();
    expect(photoProblem({ name: "a.jpg", type: "image/jpeg", size: 5 * mb + 1 })).not.toBeNull();
  });
});
