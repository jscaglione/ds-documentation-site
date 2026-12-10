import { FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";
import {
  AuthError,
  AuthFooterLink,
  AuthNotice,
  AuthShell,
  AuthSubmitButton,
  AuthTextLink,
  AuthTitle,
  AuthUnconfigured,
  authInputStyle,
  authLabelStyle,
} from "../components/AuthShell";
import { Loader2 } from "lucide-react";

/** Matches the minimum already enforced on sign-up. Supabase's project minimum must be at most this. */
const MIN_PASSWORD_LENGTH = 8;

const INVALID_MESSAGE = "This reset link is invalid or has expired.";

type Phase = "checking" | "ready" | "invalid" | "success";

function humanizeUrlError(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}

function currentUrlError(): string | null {
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const raw =
    hash.get("error_description") ||
    url.searchParams.get("error_description") ||
    hash.get("error") ||
    url.searchParams.get("error");
  return raw ? humanizeUrlError(raw) : null;
}

function readFailure(err: unknown): { message: string; code?: string } {
  if (err && typeof err === "object") {
    const value = err as { message?: unknown; code?: unknown };
    return {
      message: typeof value.message === "string" && value.message ? value.message : "Something went wrong",
      code: typeof value.code === "string" ? value.code : undefined,
    };
  }
  if (err instanceof Error && err.message) return { message: err.message };
  return { message: "Something went wrong" };
}

function isMissingSession(error: { message: string; code?: string }): boolean {
  const code = (error.code ?? "").toLowerCase();
  return code === "session_not_found" || /auth session missing/i.test(error.message);
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const { clearPasswordRecovery, signOut, passwordRecovery } = useAuth();
  const [phase, setPhase] = useState<Phase>("checking");
  const [detail, setDetail] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recovered = useRef(false);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    const client = supabase;

    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (event === "PASSWORD_RECOVERY" && session) {
        recovered.current = true;
        setPhase("ready");
      }
    });

    function fail(message?: string) {
      if (cancelled || recovered.current) return;
      if (message) setDetail(message);
      clearPasswordRecovery();
      setPhase("invalid");
    }

    (async () => {
      const urlError = currentUrlError();
      if (urlError) {
        fail(urlError);
        return;
      }

      const { data } = await client.auth.getSession();
      if (cancelled || recovered.current) return;

      const code = new URL(window.location.href).searchParams.get("code");
      // The client uses the implicit flow, so detectSessionInUrl only consumes
      // hash tokens. A leftover `?code=` is a PKCE callback (or a client later
      // switched to flowType "pkce" whose automatic exchange did not finish).
      // Exchange it once. When flowType is already "pkce", initialize() removes
      // the param after a successful exchange and this branch does not run.
      if (code) {
        const { data: exchanged, error: exchangeError } = await client.auth.exchangeCodeForSession(code);
        if (cancelled || recovered.current) return;
        if (!exchangeError && exchanged.session) {
          const clean = new URL(window.location.href);
          clean.searchParams.delete("code");
          clean.searchParams.delete("sb_flow_id");
          window.history.replaceState(window.history.state, "", `${clean.pathname}${clean.search}${clean.hash}`);
          setPhase("ready");
          return;
        }
        fail();
        return;
      }

      if (data.session) {
        setPhase("ready");
        return;
      }

      fail();
    })();

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [clearPasswordRecovery]);

  useEffect(() => {
    if (phase !== "success") return;
    const id = window.setTimeout(() => navigate("/", { replace: true }), 1600);
    return () => window.clearTimeout(id);
  }, [phase, navigate]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    if (!supabase) {
      setError("Supabase is not configured");
      return;
    }

    setBusy(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        const failure = readFailure(updateError);
        if (isMissingSession(failure)) {
          setPhase("invalid");
          return;
        }
        setError(failure.message);
        return;
      }
      clearPasswordRecovery();
      setPhase("success");
    } catch (err) {
      const failure = readFailure(err);
      if (isMissingSession(failure)) {
        setPhase("invalid");
        return;
      }
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    clearPasswordRecovery();
    if (passwordRecovery) await signOut();
    navigate(passwordRecovery ? "/login" : "/", { replace: true });
  }

  if (!isSupabaseConfigured) return <AuthUnconfigured />;

  if (phase === "checking") {
    return (
      <AuthShell>
        <div className="flex items-center justify-center" style={{ minHeight: "88px" }}>
          <Loader2 size={18} className="animate-spin" style={{ color: "var(--muted-foreground)" }} />
        </div>
      </AuthShell>
    );
  }

  if (phase === "invalid") {
    const extra = detail && !/invalid or has expired/i.test(detail) ? detail : null;
    return (
      <AuthShell>
        <AuthTitle title="Reset link expired" subtitle={INVALID_MESSAGE} />
        <div className="flex flex-col gap-4">
          {extra && <AuthError>{extra}</AuthError>}
          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", margin: 0, textAlign: "center" }}>
            <AuthTextLink to="/forgot-password">Request a new link</AuthTextLink>
          </p>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0, textAlign: "center" }}>
            <AuthTextLink to="/login">← Back to sign in</AuthTextLink>
          </p>
        </div>
        <AuthFooterLink to="/">← Back to the docs</AuthFooterLink>
      </AuthShell>
    );
  }

  if (phase === "success") {
    return (
      <AuthShell>
        <AuthTitle title="Password updated" />
        <div className="flex flex-col gap-4">
          <AuthNotice>Your password has been changed. Taking you to the docs…</AuthNotice>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", margin: 0, textAlign: "center" }}>
            <AuthTextLink to="/">Continue</AuthTextLink>
          </p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <AuthTitle
        title="Set a new password"
        subtitle="Choose a password for your account. You'll stay signed in afterwards."
      />
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div>
          <label style={authLabelStyle} htmlFor="password">New password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            autoFocus
            required
            minLength={MIN_PASSWORD_LENGTH}
            style={authInputStyle}
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)", margin: "6px 0 0" }}>
            At least {MIN_PASSWORD_LENGTH} characters.
          </p>
        </div>
        <div>
          <label style={authLabelStyle} htmlFor="confirm">Confirm password</label>
          <input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            style={authInputStyle}
            value={confirm}
            onChange={e => setConfirm(e.target.value)}
          />
        </div>

        {error && <AuthError>{error}</AuthError>}

        <AuthSubmitButton busy={busy}>Update password</AuthSubmitButton>
      </form>

      <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: "16px 0 0", textAlign: "center" }}>
        <button
          type="button"
          onClick={() => { void handleCancel(); }}
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.8125rem",
            color: "var(--primary)",
            background: "none",
            border: "none",
            cursor: "pointer",
            padding: 0,
          }}
        >
          Cancel
        </button>
      </p>
    </AuthShell>
  );
}
