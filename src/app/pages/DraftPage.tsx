import { useParams } from "react-router";
import { useEditMode } from "../contexts/EditModeContext";
import { EditableText } from "../components/EditableText";
import {
  DRAFT_BODY_FALLBACK,
  DRAFT_DESCRIPTION_FALLBACK,
  DRAFT_SECTION_TITLE_FALLBACK,
  DRAFT_TITLE_FALLBACK,
  draftEditKeys,
  draftShowsPlaceholder,
} from "../lib/docEdits";

export function DraftPage() {
  const { id = "" } = useParams<{ id: string }>();
  const { isEditing, getContent, addedNavItems, loading } = useEditMode();
  const keys = draftEditKeys(id);
  const exists = addedNavItems.some(item => item.id === id);

  if (!loading && !exists) {
    return (
      <div>
        <h1
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "2rem",
            fontWeight: 700,
            letterSpacing: "-0.03em",
            lineHeight: 1.2,
            color: "var(--foreground)",
            margin: "0 0 0.75rem",
          }}
        >
          Page removed
        </h1>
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
          This page is no longer in the documentation.
        </p>
      </div>
    );
  }

  const sectionTitle = getContent(keys.sectionTitle, DRAFT_SECTION_TITLE_FALLBACK);
  const body = getContent(keys.body, DRAFT_BODY_FALLBACK);
  const showPlaceholder = !isEditing && draftShowsPlaceholder({ sectionTitle, body });

  return (
    <div>
      <div style={{ paddingBottom: "2rem", borderBottom: "1px solid var(--border)", marginBottom: "2rem" }}>
        <h1
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "2rem",
            fontWeight: 700,
            letterSpacing: "-0.03em",
            lineHeight: 1.2,
            color: "var(--foreground)",
            margin: "0 0 0.75rem",
          }}
        >
          {/* Same key as the sidebar label, so the two stay in sync. */}
          <EditableText id={keys.title} as="span">
            {DRAFT_TITLE_FALLBACK}
          </EditableText>
        </h1>
        <EditableText
          id={keys.description}
          as="p"
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "1rem",
            color: "var(--muted-foreground)",
            lineHeight: 1.65,
            margin: 0,
            maxWidth: "62ch",
          }}
        >
          {DRAFT_DESCRIPTION_FALLBACK}
        </EditableText>
      </div>

      {showPlaceholder ? (
        <div
          style={{
            padding: "2rem",
            border: "2px dashed var(--border)",
            borderRadius: "var(--radius)",
            textAlign: "center",
            marginBottom: "3rem",
          }}
        >
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "0.875rem",
              color: "var(--muted-foreground)",
              margin: 0,
            }}
          >
            {DRAFT_BODY_FALLBACK}
          </p>
        </div>
      ) : (
        <section style={{ marginBottom: "3rem" }}>
          <h2
            id={`draft-${id}-section`}
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "1.25rem",
              fontWeight: 600,
              letterSpacing: "-0.015em",
              color: "var(--foreground)",
              margin: "0 0 0.75rem",
              scrollMarginTop: "80px",
            }}
          >
            <EditableText id={keys.sectionTitle} as="span">
              {DRAFT_SECTION_TITLE_FALLBACK}
            </EditableText>
          </h2>
          <EditableText
            id={keys.body}
            as="p"
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "0.9375rem",
              lineHeight: 1.7,
              color: "var(--foreground)",
              margin: 0,
              maxWidth: "68ch",
            }}
          >
            {DRAFT_BODY_FALLBACK}
          </EditableText>
        </section>
      )}
    </div>
  );
}
