import { useState, type FormEvent } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { supabase } from "@/integrations/supabase/client";
import { useCustomerAuth } from "@/lib/customer-auth";

export function CustomerAuthDialog() {
  const { dialogOpen, dialogMode, setDialogMode, closeAuthDialog } = useCustomerAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const switchMode = (mode: "signin" | "signup") => {
    setDialogMode(mode);
    setError("");
    setNotice("");
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setError("");
      setNotice("");
      closeAuthDialog();
    }
  };

  const submitGoogle = async () => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const redirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}${window.location.pathname}${window.location.search}`
          : undefined;
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        ...(redirectTo ? { options: { redirectTo } } : {}),
      });
      if (oauthError) {
        setError(oauthError.message || "Google sign-in is not available right now.");
        setBusy(false);
      }
    } catch {
      setError("Google sign-in could not be started. Please try again.");
      setBusy(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Enter your email address.");
      return;
    }
    if (dialogMode === "signup") {
      if (password.length < 8) {
        setError("Use a password of at least 8 characters.");
        return;
      }
      if (password !== confirm) {
        setError("The two passwords don’t match.");
        return;
      }
    }

    setBusy(true);
    try {
      if (dialogMode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInError) {
          setError("That email and password don’t match an account.");
          return;
        }
        closeAuthDialog();
      } else {
        const redirectTo =
          typeof window !== "undefined" ? `${window.location.origin}/cart` : undefined;
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          ...(redirectTo ? { options: { emailRedirectTo: redirectTo } } : {}),
        });
        if (signUpError) {
          const lower = signUpError.message.toLowerCase();
          if (lower.includes("already")) {
            setError("An account with this email already exists. Try signing in instead.");
          } else if (lower.includes("password") || lower.includes("weak")) {
            setError("Choose a stronger password (at least 8 characters).");
          } else {
            setError(signUpError.message || "Could not create your account. Please try again.");
          }
          return;
        }
        if (data.session) {
          closeAuthDialog();
        } else {
          setNotice("Account created! Check your email to confirm your address, then sign in.");
          setPassword("");
          setConfirm("");
        }
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="auth-modal">
        <DialogHeader>
          <span className="eyebrow">Customer account</span>
          <DialogTitle className="auth-modal-title">
            {dialogMode === "signin" ? "Sign in to continue your enquiry" : "Create an account"}
          </DialogTitle>
          <DialogDescription>
            {dialogMode === "signin"
              ? "Sign in with your email or Google account to send your WhatsApp enquiry."
              : "Create an account to send your enquiry to our team."}
          </DialogDescription>
        </DialogHeader>

        <button
          type="button"
          className="oauth-google-button"
          disabled={busy}
          onClick={() => void submitGoogle()}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          Continue with Google
        </button>

        <div className="auth-divider" aria-hidden="true">
          <span>or</span>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Account mode">
          <button
            type="button"
            role="tab"
            aria-selected={dialogMode === "signin"}
            className={`auth-tab ${dialogMode === "signin" ? "active" : ""}`}
            onClick={() => switchMode("signin")}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={dialogMode === "signup"}
            className={`auth-tab ${dialogMode === "signup" ? "active" : ""}`}
            onClick={() => switchMode("signup")}
          >
            Create account
          </button>
        </div>

        <form className="auth-form" onSubmit={submit}>
          <label className="form-field">
            <span>Email address</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label className="form-field">
            <span>Password</span>
            <PasswordInput
              autoComplete={dialogMode === "signup" ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={dialogMode === "signup" ? 8 : undefined}
              required
            />
          </label>
          {dialogMode === "signup" && (
            <label className="form-field">
              <span>Repeat password</span>
              <PasswordInput
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                required
              />
            </label>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="form-success" role="status">
              {notice}
            </p>
          )}
          <button type="submit" className="button-primary login-submit" disabled={busy}>
            {busy ? "Please wait…" : dialogMode === "signin" ? "Sign in" : "Create account"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
