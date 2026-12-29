import { ReactNode } from "react";
import { Link } from "react-router";
import { Loader2, Shield } from "lucide-react";
import { BrandingHead } from "./BrandingHead";

export const authInputStyle: React.CSSProperties = {
  width: "100%",
  fontFamily: "var(--font-sans)",
  fontSize: "0.875rem",
  padding: "9px 11px",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  background: "var(--input-background)",
  color: "var(--foreground)",
  outline: "none",
};

export const authLabelStyle: React.CSSProperties = {
  display: "block",
  fontFamily: "var(--font-sans)",
  fontSize: "0.75rem",
  fontWeight: 600,
  color: "var(--foreground)",
  marginBottom: "5px",
};

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div
      className="min-h-screen flex items-center justify-center px-6"
      style={{ background: "var(--background)" }}
    >
      <BrandingHead />
      <div
        style={{
          width: "100%",
          maxWidth: "380px",
          background: "var(--card)",
          border: "1px solid var(--border)",
          borderRadius: "calc(var(--radius) + 4px)",
          padding: "28px",
        }}
      >
        <div
          className="mb-5"
          style={{
            width: "36px",
            height: "36px",
            borderRadius: "10px",
            background: "color-mix(in srgb,var(--primary) 10%,transparent)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Shield size={18} style={{ color: "var(--primary)" }} />
        </div>
        {children}
      </div>
    </div>
  );
}

export function AuthTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <>
      <h1
        style={{
          fontFamily: "var(--font-sans)",
          fontSize: "1.125rem",
          fontWeight: 700,
          color: "var(--foreground)",
          margin: subtitle ? "0 0 4px" : "0 0 20px",
          letterSpacing: "-0.02em",
        }}
      >
        {title}
      </h1>
      {subtitle && (
        <p
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.8125rem",
            color: "var(--muted-foreground)",
            margin: "0 0 20px",
            lineHeight: 1.5,
          }}
        >
          {subtitle}
        </p>
      )}
    </>
  );
}

export function AuthError({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      style={{
        fontFamily: "var(--font-sans)",
        fontSize: "0.8125rem",
        color: "var(--danger-foreground)",
        background: "var(--danger-muted)",
        border: "1px solid var(--danger-foreground)",
        borderRadius: "var(--radius)",
        padding: "8px 10px",
        margin: 0,
        overflowWrap: "anywhere",
        lineHeight: 1.5,
      }}
    >
      {children}
    </p>
  );
}

export function AuthNotice({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      style={{
        fontFamily: "var(--font-sans)",
        fontSize: "0.8125rem",
        color: "var(--success-foreground)",
        background: "var(--success-muted)",
        borderRadius: "var(--radius)",
        padding: "8px 10px",
        margin: 0,
        lineHeight: 1.5,
      }}
    >
      {children}
    </p>
  );
}

export function AuthSubmitButton({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="flex items-center justify-center gap-2"
      style={{
        fontFamily: "var(--font-sans)",
        fontSize: "0.875rem",
        fontWeight: 600,
        color: "var(--primary-foreground)",
        background: busy ? "var(--muted-foreground)" : "var(--primary)",
        border: "none",
        borderRadius: "var(--radius)",
        padding: "9px 16px",
        cursor: busy ? "default" : "pointer",
        width: "100%",
      }}
    >
      {busy && <Loader2 size={13} className="animate-spin" />}
      {children}
    </button>
  );
}

export function AuthTextLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      style={{
        fontFamily: "var(--font-sans)",
        fontSize: "0.8125rem",
        color: "var(--primary)",
        textDecoration: "none",
      }}
    >
      {children}
    </Link>
  );
}

export function AuthFooterLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <p
      style={{
        fontFamily: "var(--font-sans)",
        fontSize: "0.75rem",
        color: "var(--muted-foreground)",
        margin: "20px 0 0",
        textAlign: "center",
      }}
    >
      <Link to={to} style={{ color: "var(--muted-foreground)", textDecoration: "none" }}>
        {children}
      </Link>
    </p>
  );
}

export function AuthUnconfigured() {
  return (
    <AuthShell>
      <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.875rem", color: "var(--muted-foreground)", margin: 0, lineHeight: 1.6 }}>
        Supabase is not configured. Add <code style={{ fontFamily: "var(--font-mono)" }}>VITE_SUPABASE_URL</code> and{" "}
        <code style={{ fontFamily: "var(--font-mono)" }}>VITE_SUPABASE_ANON_KEY</code> to{" "}
        <code style={{ fontFamily: "var(--font-mono)" }}>.env.local</code> and restart the dev server.
      </p>
    </AuthShell>
  );
}
