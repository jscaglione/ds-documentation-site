import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { useAuth } from "../contexts/AuthContext";
import { DocComponent, DocComponentLoad, loadDocComponentBySlug } from "../lib/api";

// Hand-rolled, not DocPage: DocPage embeds Storybook on every /components path.
// Storybook links on imported pages are a later step.

export function ImportedComponentPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { canEdit } = useAuth();
  const [load, setLoad] = useState<DocComponentLoad | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoad(null);
    setError(null);
    loadDocComponentBySlug(slug)
      .then(result => {
        if (!cancelled) setLoad(result);
      })
      .catch(e => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load this component");
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (error) return <Message title="Could not load this component" body={error} />;
  if (!load) return <Message title="Loading" body="Loading this component…" />;

  if (load.state === "unconfigured") {
    return (
      <Message
        title="Supabase is not configured"
        body="Add the Supabase URL and anon key, then restart the dev server."
      />
    );
  }
  if (load.state === "unavailable") {
    return (
      <Message
        title="Imported components are not available yet"
        body="Apply the latest Supabase migration, then reload this page."
      />
    );
  }

  const component = load.state === "ready" ? visibleComponent(load.component, canEdit) : null;
  if (!component) {
    return (
      <Message
        title="Component not found"
        body="No published component uses this address. Drafts are visible to editors only."
      />
    );
  }

  const description = textField(component.content.description);
  const body = textField(component.content.body);

  return (
    <div>
      <div style={{ paddingBottom: "2rem", borderBottom: "1px solid var(--border)", marginBottom: "2rem" }}>
        <div className="flex items-center gap-3 flex-wrap" style={{ marginBottom: "0.75rem" }}>
          <h1
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "2rem",
              fontWeight: 700,
              letterSpacing: "-0.03em",
              lineHeight: 1.2,
              color: "var(--foreground)",
              margin: 0,
            }}
          >
            {component.displayName}
          </h1>
          {component.status === "draft" && (
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "0.6875rem",
                fontWeight: 700,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: "#9A3412",
                background: "#FFF7ED",
                borderRadius: "var(--radius)",
                padding: "2px 8px",
              }}
            >
              Draft
            </span>
          )}
        </div>
        <p
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "1rem",
            color: "var(--muted-foreground)",
            lineHeight: 1.65,
            margin: 0,
            maxWidth: "62ch",
          }}
        >
          {description || "Imported from Figma. This page has no overview yet."}
        </p>
      </div>
      {body && (
        <p
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.9375rem",
            color: "var(--foreground)",
            lineHeight: 1.7,
            margin: 0,
            maxWidth: "68ch",
            whiteSpace: "pre-wrap",
          }}
        >
          {body}
        </p>
      )}
    </div>
  );
}

function visibleComponent(component: DocComponent, canEdit: boolean): DocComponent | null {
  if (component.status === "draft" && !canEdit) return null;
  return component;
}

function textField(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function Message({ title, body }: { title: string; body: string }) {
  return (
    <div style={{ paddingTop: "1rem" }}>
      <h1
        style={{
          fontFamily: "var(--font-sans)",
          fontSize: "1.5rem",
          fontWeight: 700,
          letterSpacing: "-0.02em",
          color: "var(--foreground)",
          margin: "0 0 0.5rem",
        }}
      >
        {title}
      </h1>
      <p
        style={{
          fontFamily: "var(--font-sans)",
          fontSize: "0.9375rem",
          color: "var(--muted-foreground)",
          lineHeight: 1.6,
          margin: 0,
          maxWidth: "52ch",
        }}
      >
        {body}
      </p>
    </div>
  );
}
