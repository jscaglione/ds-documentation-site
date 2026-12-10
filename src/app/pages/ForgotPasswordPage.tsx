import { FormEvent, useState } from "react";
import { Link } from "react-router";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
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

const SUCCESS_MESSAGE = "If an account exists for that email, we've sent a reset link.";

interface AuthFailure {
  message: string;
  status?: number;
  code?: string;
}

function readFailure(err: unknown): AuthFailure {
  if (err && typeof err === "object") {
    const value = err as { message?: unknown; status?: unknown; code?: unknown };
    return {
      message: typeof value.message === "string" && value.message ? value.message : "Something went wrong",
      status: typeof value.status === "number" ? value.status : undefined,
      code: typeof value.code === "string" ? value.code : undefined,
    };
  }
  if (err instanceof Error && err.message) return { message: err.message };
  return { message: "Something went wrong" };
}

/** Account-lookup failures stay on the neutral success path so the form does not reveal who is registered. */
function hidesAccountExistence(error: AuthFailure): boolean {
  const code = (error.code ?? "").toLowerCase();
  return code === "user_not_found" || /user not found/i.test(error.message);
}

function isRateLimited(error: AuthFailure): boolean {
  const code = (error.code ?? "").toLowerCase();
  return (
    error.status === 429 ||
    code.includes("rate_limit") ||
    /rate limit/i.test(error.message) ||
    /only request this/i.test(error.message) ||
    /for security purposes/i.test(error.message)
  );
}

function formatSubmitError(error: AuthFailure): string {
  if (isRateLimited(error)) {
    return error.message || "Too many reset requests. Wait a minute and try again.";
  }
  if (/failed to fetch|network/i.test(error.message)) {
    return "Could not send the reset email. Check your connection and try again.";
  }
  return error.message;
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = email.trim();
    if (!trimmed) {
      setError("Enter an email address.");
      return;
    }
    if (!supabase) {
      setError("Supabase is not configured");
      return;
    }

    setBusy(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}reset-password`,
      });
      if (resetError) {
        const failure = readFailure(resetError);
        if (hidesAccountExistence(failure)) {
          setSent(true);
          return;
        }
        setError(formatSubmitError(failure));
        return;
      }
      setSent(true);
    } catch (err) {
      const failure = readFailure(err);
      if (hidesAccountExistence(failure)) {
        setSent(true);
        return;
      }
      setError(formatSubmitError(failure));
    } finally {
      setBusy(false);
    }
  }

  if (!isSupabaseConfigured) return <AuthUnconfigured />;

  return (
    <AuthShell>
      <AuthTitle
        title={sent ? "Check your email" : "Reset password"}
        subtitle={
          sent
            ? undefined
            : "Enter your email and we'll send a link to choose a new password."
        }
      />

      {sent ? (
        <div className="flex flex-col gap-4">
          <AuthNotice>{SUCCESS_MESSAGE}</AuthNotice>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0, textAlign: "center" }}>
            <AuthTextLink to="/login">← Back to sign in</AuthTextLink>
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label style={authLabelStyle} htmlFor="email">Email</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              autoFocus
              required
              style={authInputStyle}
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
          </div>

          {error && <AuthError>{error}</AuthError>}

          <AuthSubmitButton busy={busy}>Send reset link</AuthSubmitButton>

          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0, textAlign: "center" }}>
            <Link
              to="/login"
              style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--primary)", textDecoration: "none" }}
            >
              ← Back to sign in
            </Link>
          </p>
        </form>
      )}

      <AuthFooterLink to="/">← Back to the docs</AuthFooterLink>
    </AuthShell>
  );
}
