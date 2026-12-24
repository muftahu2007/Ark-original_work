import {
  ArrowLeft,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Package,
  Settings,
  ShieldCheck,
  Tag,
  Users,
} from "lucide-react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";

import { AdminLogin } from "@/components/admin/AdminLogin";
import {
  AccountsPanel,
  AuditPanel,
  PasswordPanel,
  SettingsPanel,
} from "@/components/admin/AdminOnlyPanels";
import { CategoriesPanel, DashboardPanel, ProductsPanel } from "@/components/admin/CatalogPanels";
import { supabase } from "@/integrations/supabase/client";
import { adminCatalogQuery, staffAccessQuery } from "@/lib/admin";
import {
  ADMIN_SESSION_TIMEOUT_MS,
  clearAdminLastActive,
  isAdminSessionExpired,
  writeAdminLastActive,
} from "@/lib/admin-session-timeout";
import { getClientAppSurface } from "@/lib/app-surface";
import { useStore } from "@/lib/store";

const allTabs = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, adminOnly: false },
  { id: "categories", label: "Categories", icon: Tag, adminOnly: false },
  { id: "products", label: "Products", icon: Package, adminOnly: false },
  { id: "settings", label: "Settings", icon: Settings, adminOnly: true },
  { id: "accounts", label: "Accounts", icon: Users, adminOnly: true },
  { id: "audit", label: "Audit log", icon: History, adminOnly: true },
  { id: "password", label: "My password", icon: KeyRound, adminOnly: false },
] as const;
type AdminTab = (typeof allTabs)[number]["id"];

export const Route = createFileRoute("/admin")({
  ssr: false,
  beforeLoad: () => {
    if (getClientAppSurface() === "storefront") {
      throw notFound();
    }
  },
  validateSearch: z.object({ tab: z.string().optional() }),
  component: AdminPage,
  head: () => ({
    meta: [
      { title: "Store management | Global Ark Resources" },
      { name: "description", content: "Sign in to manage the Global Ark Resources storefront." },
      { property: "og:title", content: "Store management | Global Ark Resources" },
      {
        property: "og:description",
        content: "Sign in to manage the Global Ark Resources storefront.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

function AdminPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { settings } = useStore();
  const access = useQuery(staffAccessQuery);
  const [timeoutNotice, setTimeoutNotice] = useState<string | undefined>(undefined);
  const signingOutRef = useRef(false);

  const signOut = useCallback(
    async (notice?: string) => {
      if (signingOutRef.current) return;
      signingOutRef.current = true;
      try {
        clearAdminLastActive();
        setTimeoutNotice(notice);
        try {
          await supabase.rpc("log_auth_event", { _action: "auth.logout" });
        } catch {
          // Proceed with sign-out even if audit logging fails.
        }
        await supabase.auth.signOut();
        queryClient.removeQueries({ queryKey: ["admin-catalog"] });
        queryClient.removeQueries({ queryKey: ["accounts"] });
        queryClient.removeQueries({ queryKey: ["audit-log"] });
        await queryClient.invalidateQueries({ queryKey: staffAccessQuery.queryKey });
      } finally {
        signingOutRef.current = false;
      }
    },
    [queryClient],
  );

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        clearAdminLastActive();
        void queryClient.invalidateQueries({ queryKey: staffAccessQuery.queryKey });
      } else if (event === "SIGNED_IN" && session?.user?.id) {
        writeAdminLastActive(session.user.id);
        setTimeoutNotice(undefined);
      }
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);

  const readyUserId = access.data?.state === "ready" ? access.data.userId : null;

  useEffect(() => {
    if (!readyUserId) return;

    const timeoutMessage =
      "Your session timed out after 15 minutes away from the page. Please sign in again.";

    if (isAdminSessionExpired(readyUserId)) {
      void signOut(timeoutMessage);
      return;
    }

    let timerId: number | undefined;
    let lastWriteAt = 0;

    const scheduleTimeout = () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        void signOut(timeoutMessage);
      }, ADMIN_SESSION_TIMEOUT_MS);
    };

    const recordActivity = (force = false) => {
      const now = Date.now();
      if (force || now - lastWriteAt >= 15_000) {
        writeAdminLastActive(readyUserId, now);
        lastWriteAt = now;
      }
      scheduleTimeout();
    };

    const handleActivity = () => {
      if (document.visibilityState === "visible") {
        recordActivity();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        writeAdminLastActive(readyUserId);
      } else if (document.visibilityState === "visible") {
        if (isAdminSessionExpired(readyUserId)) {
          void signOut(timeoutMessage);
          return;
        }
        recordActivity(true);
      }
    };

    const handlePageHide = () => {
      writeAdminLastActive(readyUserId);
    };

    recordActivity(true);

    const events: Array<keyof WindowEventMap> = [
      "pointerdown",
      "keydown",
      "scroll",
      "touchstart",
      "focus",
    ];
    for (const eventName of events) {
      window.addEventListener(eventName, handleActivity, { passive: true });
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      for (const eventName of events) {
        window.removeEventListener(eventName, handleActivity);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [readyUserId, signOut]);

  if (access.isPending)
    return (
      <div className="admin-login-page">
        <main className="login-wrap">
          <p className="saved-note">Checking your access…</p>
        </main>
      </div>
    );
  if (!access.data || access.data.state === "signed-out")
    return <AdminLogin notice={timeoutNotice} />;
  if (access.data.state === "denied") {
    return (
      <div className="admin-login-page">
        <header className="admin-top">
          <Link to="/" className="brand-wordmark">
            {settings.businessName}
          </Link>
        </header>
        <main className="login-wrap">
          <div className="login-card admin-denied">
            <span className="eyebrow">Store management</span>
            <h1>No access</h1>
            <p>{access.data.reason}</p>
            <button
              type="button"
              className="button-primary login-submit"
              onClick={() => void signOut()}
            >
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </main>
      </div>
    );
  }

  const { role, email } = access.data;
  const tabs = allTabs.filter((tab) => !tab.adminOnly || role === "admin");
  const activeTab: AdminTab = tabs.find((tab) => tab.id === search.tab)?.id ?? "dashboard";
  const changeTab = (tab: AdminTab) =>
    void navigate({ to: ".", search: (previous) => ({ ...previous, tab }) });

  return (
    <div className="admin-page">
      <header className="admin-top">
        <Link to="/" className="brand-wordmark">
          {settings.businessName}
        </Link>
        <div className="admin-top-right">
          <span className="role-badge">
            <ShieldCheck size={14} /> {role}
          </span>
          <span className="admin-user-email">{email}</span>
          <button className="icon-action" type="button" onClick={() => void signOut()}>
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </header>
      <main className="admin-main">
        <div className="admin-heading">
          <div>
            <span className="eyebrow">Store management</span>
            <h1>{tabs.find((item) => item.id === activeTab)?.label ?? "Dashboard"}</h1>
            <p>Manage your product showcase and the details customers see.</p>
          </div>
          <Link className="button-secondary" to="/">
            <ArrowLeft size={15} /> View storefront
          </Link>
        </div>
        <nav className="admin-tabs" aria-label="Admin sections" role="tablist">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={activeTab === id}
              type="button"
              className={`admin-tab ${activeTab === id ? "active" : ""}`}
              onClick={() => changeTab(id)}
            >
              <Icon size={15} /> {label}
            </button>
          ))}
        </nav>
        <AdminPanels
          tab={activeTab}
          isAdmin={role === "admin"}
          onManageProducts={() => changeTab("products")}
        />
      </main>
    </div>
  );
}

function AdminPanels({
  tab,
  isAdmin,
  onManageProducts,
}: {
  tab: AdminTab;
  isAdmin: boolean;
  onManageProducts: () => void;
}) {
  const catalog = useQuery(adminCatalogQuery);
  if (tab === "password") return <PasswordPanel />;
  if (tab === "accounts" && isAdmin) return <AccountsPanel />;
  if (tab === "audit" && isAdmin) return <AuditPanel />;
  if (catalog.isPending) return <p className="admin-empty">Loading the catalogue…</p>;
  if (catalog.isError)
    return (
      <p className="inline-alert" role="alert">
        The catalogue could not be loaded. Refresh the page to try again.
      </p>
    );
  const { categories, products, settings } = catalog.data;
  if (tab === "categories") return <CategoriesPanel categories={categories} products={products} />;
  if (tab === "products") return <ProductsPanel categories={categories} products={products} />;
  if (tab === "settings" && isAdmin) return <SettingsPanel settings={settings} />;
  return <DashboardPanel categories={categories} products={products} onManage={onManageProducts} />;
}
