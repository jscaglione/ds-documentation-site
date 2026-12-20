import { useState, useEffect, FormEvent } from "react";
import { useNavigate, useSearchParams, Link } from "react-router";
import { useAuth } from "../contexts/AuthContext";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import {
  AuthError,
  AuthFooterLink,
  AuthNotice,
  AuthShell,
  AuthSubmitButton,
  AuthTitle,
  AuthUnconfigured,
  authInputStyle,
  authLabelStyle,
} from "../components/AuthShell";

type Mode = "signin" | "signup" | "set-password";

export function LoginPage() {
  const { session, loading, signIn, signUp, passwordRecovery } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next") || "/";

  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Recovery links belong on /reset-password. Invite and signup links still
  // finish here: supabase-js consumes the hash and a password is required.
  useEffect(() => {
    if (passwordRecovery || /type=recovery/.test(window.location.hash)) {
      navigate(`/reset-password${window.location.search}${window.location.hash}`, { replace: true });
    }
  }, [passwordRecovery, navigate]);

  useEffect(() => {
    const hash = window.location.hash;
    if (/type=(invite|signup)/.test(hash)) {
      setMode("set-password");
      setNotice("Choose a password to finish setting up your account.");
    }
  }, []);

  // Already signed in with nothing left to do — go where you were headed.
  // A recovery session is sent to /reset-password above instead.
  useEffect(() => {
    if (loading || passwordRecovery) return;
    if (/type=recovery/.test(window.location.hash)) return;
    if (session && mode !== "set-password") navigate(next, { replace: true });
  }, [loading, session, mode, next, navigate, passwordRecovery]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "signin") {
        await signIn(email, password);
        navigate(next, { replace: true });
      } else if (mode === "signup") {
        const { needsConfirmation } = await signUp(email, password, name);
        if (needsConfirmation) {
          setNotice("Check your inbox for a confirmation link, then sign in. An administrator still needs to approve the account.");
          setMode("signin");
        } else {
          navigate(next, { replace: true });
        }
      } else {
        if (!supabase) throw new Error("Supabase is not configured");
        const { error: err } = await supabase.auth.updateUser({ password });
        if (err) throw new Error(err.message);
        window.history.replaceState(null, "", window.location.pathname);
        navigate(next, { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (!isSupabaseConfigured) return <AuthUnconfigured />;

  const title =
    mode === "signin" ? "Sign in"
    : mode === "signup" ? "Create an account"
    : "Set your password";

  return (
    <AuthShell>
      <AuthTitle
        title={title}
        subtitle={mode === "set-password" ? "This finishes your invitation." : "Editing and administration require an approved account."}
      />

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {mode === "signup" && (
          <div>
            <label style={authLabelStyle} htmlFor="name">Full name</label>
            <input id="name" style={authInputStyle} value={name} onChange={e => setName(e.target.value)} required />
          </div>
        )}

        {mode !== "set-password" && (
          <div>
            <label style={authLabelStyle} htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" style={authInputStyle} value={email} onChange={e => setEmail(e.target.value)} required />
          </div>
        )}

        <div>
          <div className="flex items-baseline justify-between" style={{ marginBottom: "5px" }}>
            <label style={{ ...authLabelStyle, marginBottom: 0 }} htmlFor="password">Password</label>
            {mode === "signin" && (
              <Link
                to="/forgot-password"
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "0.75rem",
                  color: "var(--primary)",
                  textDecoration: "none",
                }}
              >
                Forgot password?
              </Link>
            )}
          </div>
          <input
            id="password"
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            style={authInputStyle}
            value={password}
            onChange={e => setPassword(e.target.value)}
            minLength={mode === "signin" ? undefined : 8}
            required
          />
        </div>

        {error && <AuthError>{error}</AuthError>}
        {notice && <AuthNotice>{notice}</AuthNotice>}

        <AuthSubmitButton busy={busy}>
          {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Save password"}
        </AuthSubmitButton>
      </form>

      {mode !== "set-password" && (
        <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: "16px 0 0", textAlign: "center" }}>
          {mode === "signin" ? "No account yet? " : "Already have an account? "}
          <button
            type="button"
            onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(null); }}
            style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--primary)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
          >
            {mode === "signin" ? "Create one" : "Sign in"}
          </button>
        </p>
      )}

      <AuthFooterLink to="/">← Back to the docs</AuthFooterLink>
    </AuthShell>
  );
}
