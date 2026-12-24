import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { addToCart, type CartItem } from "./catalog";

const STORAGE_KEY = "eshop-cart-v1";

interface CartValue {
  items: CartItem[];
  /** False until the saved cart has been read from this device. */
  ready: boolean;
  add: (item: CartItem) => void;
  remove: (id: string) => void;
  has: (id: string) => boolean;
}

const CartContext = createContext<CartValue | null>(null);

function readSaved(): CartItem[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.reduce<CartItem[]>((items, entry) => {
      if (
        entry &&
        typeof entry === "object" &&
        typeof (entry as CartItem).id === "string" &&
        typeof (entry as CartItem).name === "string"
      ) {
        return addToCart(items, { id: (entry as CartItem).id, name: (entry as CartItem).name });
      }
      return items;
    }, []);
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setItems(readSaved());
    setReady(true);
    const sync = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setItems(readSaved());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* storage unavailable */
    }
  }, [items, ready]);

  const add = useCallback((item: CartItem) => setItems((current) => addToCart(current, item)), []);
  const remove = useCallback(
    (id: string) => setItems((current) => current.filter((item) => item.id !== id)),
    [],
  );
  const value = useMemo<CartValue>(
    () => ({ items, ready, add, remove, has: (id) => items.some((item) => item.id === id) }),
    [items, ready, add, remove],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used inside CartProvider");
  return value;
}
