import type { BusinessSettings, Category, Product } from "./store";

export function getPublicProducts(products: Product[], categories: Category[]) {
  const publicCategoryIds = new Set(
    categories.filter((category) => !category.hidden).map((category) => category.id),
  );
  return products.filter(
    (product) => product.status !== "hidden" && publicCategoryIds.has(product.categoryId),
  );
}

export function canDeleteCategory(categoryId: string, products: Product[]) {
  return !products.some((product) => product.categoryId === categoryId);
}

export function formatNaira(price: number | null) {
  if (price === null) return "Contact for price";
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(price);
}

const DEFAULT_CHAT_GREETING = "Hello! I’d like to ask about your products.";

/** A WhatsApp link to the shop's number from settings, with the message filled in. */
export function whatsappUrl(settings: Pick<BusinessSettings, "whatsappNumber">, message: string) {
  const phone = settings.whatsappNumber.replace(/\D/g, "");
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function productPageUrl(origin: string, productId: string) {
  return `${origin}/product/${encodeURIComponent(productId)}`;
}

function optionalDetailLines(details: Record<string, string>): string[] {
  const lines: string[] = [];
  for (const key of ["Size", "Colour", "Color", "Material"]) {
    const val = details[key]?.trim();
    if (val) lines.push(`- ${key}: ${val}`);
  }
  return lines;
}

export function productEnquiryUrl(product: Product, settings: BusinessSettings, _pageUrl?: string) {
  if (product.status !== "available") return null;
  const businessName = settings.businessName.trim() || "Global Ark Resources";
  const intro =
    settings.enquiryGreeting.trim() || `Hello ${businessName},\n\nI'm interested in purchasing:`;
  const lines = [
    intro,
    "",
    product.name,
    `- Price: ${formatNaira(product.price)}`,
    "- Quantity: 1",
    ...optionalDetailLines(product.details),
    "",
    "Please confirm availability and provide further details.",
    "",
    "Thank you.",
  ];
  return whatsappUrl(settings, lines.join("\n"));
}

/** The general chat button always sends a complete sentence, never the product greeting stub. */
export function generalChatUrl(settings: BusinessSettings) {
  return whatsappUrl(settings, settings.chatGreeting.trim() || DEFAULT_CHAT_GREETING);
}

export interface CartItem {
  id: string;
  name: string;
}

/** A product can only be in the cart once. */
export function addToCart(items: CartItem[], item: CartItem): CartItem[] {
  if (items.some((existing) => existing.id === item.id)) return items;
  return [...items, item];
}

export type CartLine = { item: CartItem; product: Product | null; available: boolean };

/** Matches saved cart items to the live catalogue and flags the ones that can no longer be bought. */
export function resolveCart(items: CartItem[], publicProducts: Product[]): CartLine[] {
  const byId = new Map(publicProducts.map((product) => [product.id, product]));
  return items.map((item) => {
    const product = byId.get(item.id) ?? null;
    return { item, product, available: product?.status === "available" };
  });
}

/** One WhatsApp message listing every available cart product without site links. */
export function cartEnquiryUrl(products: Product[], settings: BusinessSettings, _origin?: string) {
  const available = products.filter((product) => product.status === "available");
  if (available.length === 0) return null;
  const businessName = settings.businessName.trim() || "Global Ark Resources";
  const blocks = available.map((product, index) => {
    const header = available.length === 1 ? product.name : `${index + 1}. ${product.name}`;
    return [
      header,
      `- Price: ${formatNaira(product.price)}`,
      "- Quantity: 1",
      ...optionalDetailLines(product.details),
    ].join("\n");
  });
  const message = [
    `Hello ${businessName},`,
    "",
    "I'm interested in purchasing:",
    "",
    blocks.join("\n\n"),
    "",
    "Please confirm availability and provide further details.",
    "",
    "Thank you.",
  ].join("\n");
  return whatsappUrl(settings, message);
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_MAX_COUNT = 8;

/** Photos must be JPEG, PNG or WebP and at most 5 MB. Returns the problem, or null when the photo is fine. */
export function photoProblem(file: { name: string; type: string; size: number }): string | null {
  if (!(PHOTO_TYPES as readonly string[]).includes(file.type))
    return `${file.name}: photos must be JPEG, PNG or WebP.`;
  if (file.size > PHOTO_MAX_BYTES) return `${file.name}: photos can be at most 5 MB.`;
  return null;
}
