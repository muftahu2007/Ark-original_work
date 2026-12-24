import { createContext, useContext, type ReactNode } from "react";

export type ProductStatus = "available" | "sold" | "hidden";
export type CategoryFieldType = "text" | "number" | "choice";

export interface CategoryField {
  id: string;
  label: string;
  type: CategoryFieldType;
  required: boolean;
  options: string[];
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  image: string;
  imagePath: string | null;
  hidden: boolean;
  sortOrder: number;
  fields: CategoryField[];
}

export interface ProductPhoto {
  id: string;
  path: string;
  url: string;
  isMain: boolean;
}

export interface Product {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  price: number | null;
  status: ProductStatus;
  /** Photo addresses in display order. */
  images: string[];
  mainImage: string;
  photos: ProductPhoto[];
  details: Record<string, string>;
  createdAt: number;
  featured: boolean;
}

export interface BusinessSettings {
  businessName: string;
  description: string;
  whatsappNumber: string;
  enquiryGreeting: string;
  chatGreeting: string;
  address: string;
  email: string;
  homepageBanner: string;
}

export interface Catalog {
  categories: Category[];
  products: Product[];
  settings: BusinessSettings;
}

const StoreContext = createContext<Catalog | null>(null);

export function StoreProvider({ catalog, children }: { catalog: Catalog; children: ReactNode }) {
  return <StoreContext.Provider value={catalog}>{children}</StoreContext.Provider>;
}

/** The catalogue visitors are allowed to see: hidden products and categories are never in it. */
export function useStore() {
  const value = useContext(StoreContext);
  if (!value) throw new Error("useStore must be used inside StoreProvider");
  return value;
}
