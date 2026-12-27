import { ArrowLeft } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";

import { PasswordInput } from "@/components/ui/PasswordInput";
import { supabase } from "@/integrations/supabase/client";
import { recordFailedLogin, setupFirstAdmin } from "@/lib/accounts.functions";
import { staffAccessQuery } from "@/lib/admin";
import { useStore } from "@/lib/store";

export function AdminLogin({ notice }: { notice?: string | undefined }) {
  const { settings } = useStore();
  const queryClient = useQueryClient();
  const reportFailure = useServerFn(recordFailedLogin);
  const createAdmin = useServerFn(setupFirstAdmin);
  const adminExists = useQuery({
    queryKey: ["admin-exists"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_exists");
      if (error) throw new Error(error.message);
      return data;
    },
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [error, setError] = useState(notice ?? "");
  const [busy, setBusy] = useState(false);
  const isSetup = adminExists.data === false;

  const signIn = async () => {
    const result = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (result.error) {
      await reportFailure({ data: { email } }).catch(() => undefined);
      setError("That email and password don’t match an active account.");
      return;
    }
    await supabase.rpc("log_auth_event", { _action: "auth.login" });
    await queryClient.invalidateQueries({ queryKey: staffAccessQuery.queryKey });
  };

  const signInWithGoogle = async () => {
    setError("");
    setBusy(true);
    try {
      const redirectTo =
        typeof window !== "undefined" ? `${window.location.origin}/admin` : undefined;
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
    setBusy(true);
    try {
      if (isSetup) {
        if (!setupToken.trim()) {
          setError("Enter the setup code.");
          return;
        }
        if (password.length < 8) {
          setError("Use a password of at least 8 characters.");
          return;
        }
        if (password !== confirm) {
          setError("The two passwords don’t match.");
          return;
        }
        const result = await createAdmin({
          data: { email, password, setupToken: setupToken.trim() },
        });
        if (!result.ok) {
          setError(result.error);
          await queryClient.invalidateQueries({ queryKey: ["admin-exists"] });
          return;
        }
        await queryClient.invalidateQueries({ queryKey: ["admin-exists"] });
      }
      await signIn();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-login-page">
      <header className="admin-top">
        <Link to="/" className="brand-wordmark">
          {settings.businessName}
        </Link>
      </header>
      <main className="login-wrap">
        <form className="login-card" onSubmit={submit}>
          <span className="eyebrow">Store management</span>
          <h1>{isSetup ? "Set up the Admin account" : "Welcome back"}</h1>
          <p>
            {isSetup
              ? "This shop has no Admin yet. Choose the email and password for the one Admin account. This screen disappears once it is created."
              : "Sign in with the email and password for your Admin or Staff account."}
          </p>
          {!isSetup && !adminExists.isPending && (
            <>
              <button
                type="button"
                className="oauth-google-button"
                disabled={busy}
                onClick={() => void signInWithGoogle()}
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
            </>
          )}
          <label className="form-field">
            <span>Email address</span>
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label className="form-field">
            <span>Password</span>
            <PasswordInput
              autoComplete={isSetup ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={isSetup ? 8 : undefined}
            />
          </label>
          {isSetup && (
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
          {isSetup && (
            <label className="form-field">
              <span>Setup code</span>
              <input
                type="password"
                autoComplete="off"
                value={setupToken}
                onChange={(event) => setSetupToken(event.target.value)}
                required
              />
            </label>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="button-primary login-submit"
            disabled={busy || adminExists.isPending}
          >
            {busy ? "Please wait…" : isSetup ? "Create Admin account" : "Sign in"}
          </button>
          <Link className="login-back" to="/">
            <ArrowLeft size={14} /> Back to storefront
          </Link>
        </form>
      </main>
    </div>
  );
}
