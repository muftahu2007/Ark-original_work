import { Check, ChevronLeft, ChevronRight, Eye, EyeOff, Plus } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import {
  createStaff,
  handoverAdmin,
  setStaffActive,
  setStaffPassword,
} from "@/lib/accounts.functions";
import {
  AUDIT_GROUPS,
  AUDIT_PAGE_SIZE,
  fetchAccounts,
  fetchAuditLog,
  saveSettings,
  type AuditFilters,
} from "@/lib/admin";
import type { BusinessSettings } from "@/lib/store";

import { useRefreshCatalog } from "./CatalogPanels";

function message(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export function SettingsPanel({ settings }: { settings: BusinessSettings }) {
  const refresh = useRefreshCatalog();
  const [draft, setDraft] = useState(settings);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    try {
      await saveSettings(draft);
      await refresh();
      setStatus("Saved. Visitors now see these details.");
    } catch (error) {
      setStatus(message(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="admin-panel editor-panel" onSubmit={submit}>
      <div className="panel-heading">
        <div>
          <h2>Storefront settings</h2>
          <p className="panel-subtitle">
            These details appear on public pages and in WhatsApp enquiries.
          </p>
        </div>
      </div>
      <div className="form-grid">
        <label className="form-field">
          <span>Business name</span>
          <input
            required
            value={draft.businessName}
            onChange={(event) => setDraft({ ...draft, businessName: event.target.value })}
          />
        </label>
        <label className="form-field">
          <span>WhatsApp number (international format)</span>
          <input
            required
            inputMode="tel"
            pattern="[0-9+ ()-]{8,20}"
            value={draft.whatsappNumber}
            onChange={(event) => setDraft({ ...draft, whatsappNumber: event.target.value })}
            placeholder="234…"
          />
        </label>
        <label className="form-field full">
          <span>Short description</span>
          <textarea
            value={draft.description}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
          />
        </label>
        <label className="form-field full">
          <span>Product enquiry opening (the product name follows it)</span>
          <input
            value={draft.enquiryGreeting}
            onChange={(event) => setDraft({ ...draft, enquiryGreeting: event.target.value })}
          />
        </label>
        <label className="form-field full">
          <span>General chat greeting (a complete message)</span>
          <input
            value={draft.chatGreeting}
            onChange={(event) => setDraft({ ...draft, chatGreeting: event.target.value })}
          />
        </label>
        <label className="form-field">
          <span>Address</span>
          <input
            value={draft.address}
            onChange={(event) => setDraft({ ...draft, address: event.target.value })}
          />
        </label>
        <label className="form-field">
          <span>Contact email</span>
          <input
            type="email"
            value={draft.email}
            onChange={(event) => setDraft({ ...draft, email: event.target.value })}
          />
        </label>
        <label className="form-field full">
          <span>Homepage banner line</span>
          <input
            value={draft.homepageBanner}
            onChange={(event) => setDraft({ ...draft, homepageBanner: event.target.value })}
          />
        </label>
      </div>
      <div className="form-actions">
        <button className="button-primary" type="submit" disabled={busy}>
          <Check size={15} /> {busy ? "Saving…" : "Save settings"}
        </button>
        {status && (
          <span className="saved-note" role="status">
            {status}
          </span>
        )}
      </div>
    </form>
  );
}

export function AccountsPanel() {
  const queryClient = useQueryClient();
  const accounts = useQuery({ queryKey: ["accounts"], queryFn: fetchAccounts });
  const addStaff = useServerFn(createStaff);
  const toggleActive = useServerFn(setStaffActive);
  const changePassword = useServerFn(setStaffPassword);
  const releaseAdmin = useServerFn(handoverAdmin);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [handoverConfirm, setHandoverConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (
    work: () => Promise<{ ok: true } | { ok: false; error: string }>,
    done: string,
  ) => {
    setBusy(true);
    try {
      const result = await work();
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      toast.success(done);
      await queryClient.invalidateQueries({ queryKey: ["accounts"] });
      return true;
    } catch (error) {
      toast.error(message(error));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (await run(() => addStaff({ data: { email, password } }), "Staff account created.")) {
      setEmail("");
      setPassword("");
    }
  };
  return (
    <section className="admin-panel">
      <div className="panel-heading">
        <div>
          <h2>Accounts</h2>
          <p className="panel-subtitle">
            One Admin, plus Staff who can manage categories, products and photos. Nobody can sign up
            as Staff on their own.
          </p>
        </div>
      </div>
      <form className="admin-add-row" onSubmit={submit}>
        <label className="form-field">
          <span>New Staff email</span>
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
          />
        </label>
        <label className="form-field">
          <span>Starting password (8+ characters)</span>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <button className="button-primary" type="submit" disabled={busy}>
          <Plus size={15} /> Add Staff
        </button>
      </form>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th>Set new password</th>
              <th>Access</th>
            </tr>
          </thead>
          <tbody>
            {(accounts.data ?? []).map((account) => (
              <tr key={account.id}>
                <td>
                  <strong>{account.email}</strong>
                </td>
                <td style={{ textTransform: "capitalize" }}>{account.role}</td>
                <td>
                  <span className={`visibility-pill ${account.active ? "" : "is-hidden"}`}>
                    {account.active ? "Active" : "Inactive"}
                  </span>
                </td>
                <td>
                  {account.role === "admin" ? (
                    <span className="form-hint">Use “My password”</span>
                  ) : (
                    <form
                      className="password-change-row"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        const next = passwords[account.id] ?? "";
                        if (
                          await run(
                            () => changePassword({ data: { userId: account.id, password: next } }),
                            "Password updated.",
                          )
                        )
                          setPasswords((current) => ({ ...current, [account.id]: "" }));
                      }}
                    >
                      <input
                        aria-label={`New password for ${account.email}`}
                        type="password"
                        minLength={8}
                        autoComplete="new-password"
                        value={passwords[account.id] ?? ""}
                        onChange={(event) =>
                          setPasswords((current) => ({
                            ...current,
                            [account.id]: event.target.value,
                          }))
                        }
                        placeholder="New password"
                      />
                      <button
                        className="icon-action"
                        type="submit"
                        disabled={busy || (passwords[account.id] ?? "").length < 8}
                      >
                        <Check size={13} /> Update
                      </button>
                    </form>
                  )}
                </td>
                <td>
                  {account.role === "admin" ? (
                    <span className="form-hint">Always active</span>
                  ) : (
                    <button
                      className="icon-action"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () =>
                            toggleActive({ data: { userId: account.id, active: !account.active } }),
                          account.active ? "Account deactivated." : "Account activated.",
                        )
                      }
                    >
                      {account.active ? (
                        <>
                          <EyeOff size={13} /> Deactivate
                        </>
                      ) : (
                        <>
                          <Eye size={13} /> Activate
                        </>
                      )}
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {accounts.isPending && (
              <tr>
                <td colSpan={5} className="admin-empty">
                  Loading accounts…
                </td>
              </tr>
            )}
            {accounts.isError && (
              <tr>
                <td colSpan={5} className="admin-empty">
                  Accounts could not be loaded.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="admin-footnote">
        The Admin account cannot be deactivated. A deactivated Staff account can no longer sign in
        or change anything.
      </p>
      <div className="admin-handover-box">
        <div>
          <h3>Hand over Admin to the owner</h3>
          <p className="panel-subtitle">
            Clears the development audit log, releases your Admin role, and deletes your Admin login
            so the new owner can sign up as the new Admin using the setup code (
            <code>ADMIN_SETUP_TOKEN</code>).
          </p>
        </div>
        <form
          className="admin-add-row"
          onSubmit={async (event) => {
            event.preventDefault();
            if (handoverConfirm.trim() !== "HAND OVER") {
              toast.error('Type "HAND OVER" to confirm.');
              return;
            }
            setBusy(true);
            try {
              const result = await releaseAdmin({ data: { confirmText: "HAND OVER" } });
              if (!result.ok) {
                toast.error(result.error);
                return;
              }
              await supabase.auth.signOut();
              queryClient.clear();
              await queryClient.invalidateQueries({ queryKey: ["admin-exists"] });
              toast.success("Admin role released. The setup screen is now open for the new owner.");
            } catch (error) {
              toast.error(message(error));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="form-field">
            <span>Type HAND OVER to confirm</span>
            <input
              value={handoverConfirm}
              onChange={(event) => setHandoverConfirm(event.target.value)}
              placeholder="HAND OVER"
              autoComplete="off"
            />
          </label>
          <button
            className="button-danger"
            type="submit"
            disabled={busy || handoverConfirm.trim() !== "HAND OVER"}
          >
            Release Admin role
          </button>
        </form>
      </div>
    </section>
  );
}

export function PasswordPanel() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    const { error } = await supabase.auth.updateUser({ password: next, current_password: current });
    if (error)
      setStatus(
        "The password was not changed. Check your current password and choose a stronger new one.",
      );
    else {
      await supabase.rpc("log_auth_event", { _action: "account.own_password_changed" });
      setCurrent("");
      setNext("");
      setStatus("Password changed.");
    }
    setBusy(false);
  };
  return (
    <form className="admin-panel editor-panel" onSubmit={submit}>
      <div className="panel-heading">
        <div>
          <h2>My password</h2>
          <p className="panel-subtitle">Change the password you sign in with.</p>
        </div>
      </div>
      <div className="form-grid">
        <label className="form-field">
          <span>Current password</span>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
          />
        </label>
        <label className="form-field">
          <span>New password (8+ characters)</span>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={next}
            onChange={(event) => setNext(event.target.value)}
          />
        </label>
      </div>
      <div className="form-actions">
        <button className="button-primary" type="submit" disabled={busy}>
          <Check size={15} /> Change password
        </button>
        {status && (
          <span className="saved-note" role="status">
            {status}
          </span>
        )}
      </div>
    </form>
  );
}

const ACTION_LABELS: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.logout": "Signed out",
  "auth.login_failed": "Failed sign-in",
  "product.created": "Product created",
  "product.updated": "Product edited",
  "product.deleted": "Product deleted",
  "product.status_changed": "Product status changed",
  "category.created": "Category created",
  "category.updated": "Category edited",
  "category.deleted": "Category deleted",
  "category.status_changed": "Category visibility changed",
  "photo.uploaded": "Photo uploaded",
  "photo.removed": "Photo removed",
  "settings.updated": "Settings changed",
  "account.created": "Account created",
  "account.activated": "Account activated",
  "account.deactivated": "Account deactivated",
  "account.password_changed": "Password reset by Admin",
  "account.own_password_changed": "Own password changed",
};

function describe(details: unknown) {
  if (!details || typeof details !== "object" || Array.isArray(details)) return "";
  const d = details as Record<string, unknown>;
  if (typeof d["from"] === "string" && typeof d["to"] === "string")
    return `${d["from"]} → ${d["to"]}`;
  if (Array.isArray(d["changed"])) return `Changed: ${d["changed"].map(String).join(", ")}`;
  if (typeof d["role"] === "string") return `Role: ${d["role"]}`;
  return "";
}

export function AuditPanel() {
  const [filters, setFilters] = useState<AuditFilters>({
    group: "all",
    user: "",
    from: "",
    to: "",
    page: 1,
  });
  const accounts = useQuery({ queryKey: ["accounts"], queryFn: fetchAccounts });
  const log = useQuery({
    queryKey: ["audit-log", filters],
    queryFn: () => fetchAuditLog(filters),
    placeholderData: (previous) => previous,
  });
  const update = (patch: Partial<AuditFilters>) =>
    setFilters((current) => ({ ...current, page: 1, ...patch }));
  const total = log.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  return (
    <section className="admin-panel">
      <div className="panel-heading">
        <div>
          <h2>Audit log</h2>
          <p className="panel-subtitle">
            A permanent record of sign-ins and every change. Entries cannot be edited or deleted.
          </p>
        </div>
      </div>
      <div className="audit-filters">
        <div className="form-field">
          <span>Activity</span>
          <Select value={filters.group} onValueChange={(group) => update({ group })}>
            <SelectTrigger aria-label="Filter by activity">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AUDIT_GROUPS.map((group) => (
                <SelectItem key={group.id} value={group.id}>
                  {group.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="form-field">
          <span>User</span>
          <Select
            value={filters.user || "all"}
            onValueChange={(user) => update({ user: user === "all" ? "" : user })}
          >
            <SelectTrigger aria-label="Filter by user">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Everyone</SelectItem>
              {(accounts.data ?? []).map((account) => (
                <SelectItem key={account.id} value={account.email}>
                  {account.email}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <label className="form-field">
          <span>From</span>
          <input
            type="date"
            value={filters.from}
            onChange={(event) => update({ from: event.target.value })}
          />
        </label>
        <label className="form-field">
          <span>To</span>
          <input
            type="date"
            value={filters.to}
            onChange={(event) => update({ to: event.target.value })}
          />
        </label>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>User</th>
              <th>Action</th>
              <th>Item</th>
              <th>Photo</th>
            </tr>
          </thead>
          <tbody>
            {(log.data?.entries ?? []).map((entry) => (
              <tr key={entry.id}>
                <td>{new Date(entry.created_at).toLocaleString()}</td>
                <td>{entry.actor_email ?? "—"}</td>
                <td>
                  <strong>{ACTION_LABELS[entry.action] ?? entry.action}</strong>
                  <div className="audit-detail">{describe(entry.details)}</div>
                </td>
                <td>{entry.entity_label ?? "—"}</td>
                <td>
                  {entry.thumbnail ? (
                    <img
                      className="audit-thumb"
                      src={entry.thumbnail}
                      alt="Small copy of the photo"
                    />
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
            {log.isPending && (
              <tr>
                <td colSpan={5} className="admin-empty">
                  Loading…
                </td>
              </tr>
            )}
            {log.isError && (
              <tr>
                <td colSpan={5} className="admin-empty">
                  The audit log could not be loaded.
                </td>
              </tr>
            )}
            {log.data && log.data.entries.length === 0 && (
              <tr>
                <td colSpan={5} className="admin-empty">
                  No entries match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <nav className="pagination" aria-label="Audit log pages">
        <button
          type="button"
          aria-label="Previous page"
          disabled={filters.page <= 1}
          onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}
        >
          <ChevronLeft size={17} />
        </button>
        <span className="saved-note">
          Page {filters.page} of {pages} · {total} entries
        </span>
        <button
          type="button"
          aria-label="Next page"
          disabled={filters.page >= pages}
          onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}
        >
          <ChevronRight size={17} />
        </button>
      </nav>
    </section>
  );
}
