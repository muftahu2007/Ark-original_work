import type { User } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { supabase } from "@/integrations/supabase/client";

export type AuthMode = "signin" | "signup";

interface CustomerAuthValue {
  user: User | null;
  ready: boolean;
  dialogOpen: boolean;
  dialogMode: AuthMode;
  openAuthDialog: (mode?: AuthMode, onAuthenticated?: () => void) => void;
  closeAuthDialog: () => void;
  setDialogMode: (mode: AuthMode) => void;
  signOut: () => Promise<void>;
}

const CustomerAuthContext = createContext<CustomerAuthValue | null>(null);

export function CustomerAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<AuthMode>("signin");
  const pendingActionRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let mounted = true;
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setUser(data.session?.user ?? null);
        setReady(true);
      })
      .catch(() => {
        if (mounted) setReady(true);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      setReady(true);
      if (nextUser && pendingActionRef.current) {
        const action = pendingActionRef.current;
        pendingActionRef.current = null;
        setDialogOpen(false);
        action();
      }
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const openAuthDialog = useCallback((mode: AuthMode = "signin", onAuthenticated?: () => void) => {
    pendingActionRef.current = onAuthenticated ?? null;
    setDialogMode(mode);
    setDialogOpen(true);
  }, []);

  const closeAuthDialog = useCallback(() => {
    pendingActionRef.current = null;
    setDialogOpen(false);
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setUser(null);
  }, []);

  const value = useMemo<CustomerAuthValue>(
    () => ({
      user,
      ready,
      dialogOpen,
      dialogMode,
      openAuthDialog,
      closeAuthDialog,
      setDialogMode,
      signOut,
    }),
    [user, ready, dialogOpen, dialogMode, openAuthDialog, closeAuthDialog, signOut],
  );

  return <CustomerAuthContext.Provider value={value}>{children}</CustomerAuthContext.Provider>;
}

export function useCustomerAuth() {
  const value = useContext(CustomerAuthContext);
  if (!value) throw new Error("useCustomerAuth must be used inside CustomerAuthProvider");
  return value;
}
