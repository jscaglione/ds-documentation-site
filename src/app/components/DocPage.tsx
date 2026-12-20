import { createContext, CSSProperties, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router";
import { EditableText } from "./EditableText";
import { StorybookEmbedSection } from "./StorybookEmbedSection";
import { isComponentDocsPath } from "../lib/storybook";
import { useEditMode } from "../contexts/EditModeContext";
import { useSegment } from "../contexts/SegmentContext";
import { useRegisterAiAssistPage } from "../hooks/useRegisterAiAssistPage";
import { AI_SECTION_LABELS, type AiSectionId } from "../lib/aiAssist";
import {
  bulletEditKey,
  calloutEditKey,
  propDescriptionKey,
  sectionEditKeys,
  sectionTextDefault,
} from "../lib/docEdits";

const DocPageScope = createContext({ pageId: "doc" });

const bulletListStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.9375rem",
  lineHeight: 1.7,
  color: "var(--foreground)",
  paddingLeft: "1.25rem",
  margin: 0,
};

interface DocPageProps {
  /** Stable slug used as the base for edit storage keys, e.g. "button". */
  pageId: string;
  title: string;
  description: string;
  status?: "stable" | "beta" | "deprecated" | "new";
  sourceLink?: string;
  children: ReactNode;
}

export function DocPage({ pageId, title, description, status, sourceLink, children }: DocPageProps) {
  const { pathname } = useLocation();
  const { getContent, setContent } = useEditMode();
  const { activeSegment } = useSegment();
  const [sectionTargets, setSectionTargets] = useState<AiSectionId[]>([]);
  const [usageKey, setUsageKey] = useState(`${pageId}-section-usage-description`);

  useEffect(() => {
    const found: AiSectionId[] = [];
    const usageSection = document.querySelector(`[data-edit-id="${pageId}-section-usage-description"]`);
    const callout = document.querySelector(`[data-edit-id^="${pageId}-callout-"]`) as HTMLElement | null;
    if (usageSection || callout) {
      found.push("usageGuidelines");
      setUsageKey(usageSection ? `${pageId}-section-usage-description` : (callout?.dataset.editId ?? `${pageId}-section-usage-description`));
    }
    if (document.querySelector(`[data-edit-id="${pageId}-section-accessibility-description"]`)) {
      found.push("accessibilityNotes");
    }
    setSectionTargets(found);
  }, [pageId, children]);

  const assistPage = useMemo(() => ({
    pageTitle: getContent(`${pageId}-title`, title),
    designSystem: activeSegment?.label,
    section: "Documentation",
    targets: [
      {
        id: "overview" as const,
        label: AI_SECTION_LABELS.overview,
        read: () => getContent(`${pageId}-description`, description),
        write: (value: string) => setContent(`${pageId}-description`, value),
      },
      ...sectionTargets.map(id => {
        const key = id === "usageGuidelines"
          ? usageKey
          : `${pageId}-section-accessibility-description`;
        return {
          id,
          label: AI_SECTION_LABELS[id],
          read: () => getContent(key, ""),
          write: (value: string) => setContent(key, value),
        };
      }),
    ],
  }), [activeSegment?.label, description, getContent, pageId, sectionTargets, setContent, title, usageKey]);
  useRegisterAiAssistPage(assistPage);
  const statusColors: Record<string, { bg: string; text: string }> = {
    stable: { bg: "var(--success-muted)", text: "var(--success-foreground)" },
    beta: { bg: "var(--warning-muted)", text: "var(--warning-foreground)" },
    deprecated: { bg: "var(--danger-muted)", text: "var(--danger-foreground)" },
    new: { bg: "var(--info-muted)", text: "var(--info-foreground)" },
  };
  const statusStyle = status ? statusColors[status] : null;

  return (
    <DocPageScope.Provider value={{ pageId }}>
    <div>
      {/* Page header */}
      <div className="mb-10" style={{ paddingBottom: "2rem", borderBottom: "1px solid var(--border)" }}>
        <div className="flex items-start gap-3 flex-wrap mb-3">
          <h1
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "1.875rem",
              fontWeight: 600,
              letterSpacing: "-0.025em",
              color: "var(--foreground)",
              lineHeight: 1.2,
              margin: 0,
            }}
          >
            <EditableText id={`${pageId}-title`} as="span">
              {title}
            </EditableText>
          </h1>
          {status && statusStyle && (
            <span
              className="mt-1.5 px-2 py-0.5"
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "0.6875rem",
                fontWeight: 500,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                background: statusStyle.bg,
                color: statusStyle.text,
                borderRadius: "var(--radius)",
              }}
            >
              {status}
            </span>
          )}
        </div>
        <EditableText
          id={`${pageId}-description`}
          as="p"
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "1.0625rem",
            color: "var(--muted-foreground)",
            lineHeight: 1.65,
            margin: 0,
            maxWidth: "56ch",
          }}
        >
          {description}
        </EditableText>
        {sourceLink && (
          <div className="mt-4 flex items-center gap-3">
            <a
              href={sourceLink}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "0.8125rem",
                color: "var(--primary)",
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              View source ↗
            </a>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex flex-col gap-12">
        {isComponentDocsPath(pathname) && <StorybookEmbedSection />}
        {children}
      </div>
    </div>
    </DocPageScope.Provider>
  );
}

interface SectionProps {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}

export function DocSection({ id, title, description, children }: SectionProps) {
  const { pageId } = useContext(DocPageScope);
  const { getContent } = useEditMode();
  const keys = sectionEditKeys(pageId, id);
  const titleDefault = sectionTextDefault(getContent, id, title, keys.legacyTitle);
  const descriptionDefault = description
    ? sectionTextDefault(getContent, id, description, keys.legacyDescription)
    : undefined;

  return (
    <section>
      <h2
        id={id}
        style={{
          fontFamily: "var(--font-sans)",
          fontSize: "1.25rem",
          fontWeight: 600,
          letterSpacing: "-0.015em",
          color: "var(--foreground)",
          margin: "0 0 0.5rem",
          scrollMarginTop: "80px",
        }}
      >
        <EditableText id={keys.title} as="span">
          {titleDefault}
        </EditableText>
      </h2>
      {descriptionDefault && (
        <EditableText
          id={keys.description}
          as="p"
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.9375rem",
            color: "var(--muted-foreground)",
            margin: "0 0 1.25rem",
            lineHeight: 1.6,
          }}
        >
          {descriptionDefault}
        </EditableText>
      )}
      {children}
    </section>
  );
}

/** A documentation list. Each item is its own edit, in order. */
export function DocBulletList({ id, items }: { id: string; items: string[] }) {
  const { pageId } = useContext(DocPageScope);
  return (
    <ul style={bulletListStyle}>
      {items.map((item, index) => (
        <li key={`${id}-${index}`}>
          <EditableText id={bulletEditKey(pageId, id, index)} as="span">
            {item}
          </EditableText>
        </li>
      ))}
    </ul>
  );
}

/** A short usage note. The whole note is one edit. */
export function DocCallout({ id, children }: { id: string; children: string }) {
  const { pageId } = useContext(DocPageScope);
  return (
    <div
      style={{
        marginTop: "1.25rem",
        border: "1px solid var(--border)",
        borderLeft: "3px solid var(--primary)",
        background: "color-mix(in srgb, var(--primary) 6%, var(--card))",
        borderRadius: "var(--radius)",
        padding: "12px 16px",
      }}
    >
      <EditableText
        id={calloutEditKey(pageId, id)}
        as="p"
        style={{
          fontFamily: "var(--font-sans)",
          fontSize: "0.9375rem",
          lineHeight: 1.6,
          color: "var(--foreground)",
          margin: 0,
        }}
      >
        {children}
      </EditableText>
    </div>
  );
}

interface PreviewBoxProps {
  children: ReactNode;
  label?: string;
  dark?: boolean;
}

export function PreviewBox({ children, label, dark }: PreviewBoxProps) {
  return (
    <div>
      {label && (
        <div
          className="px-3 py-1.5"
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: "0.6875rem",
            fontWeight: 500,
            color: "var(--muted-foreground)",
            letterSpacing: "0.03em",
            background: "var(--muted)",
            borderRadius: "var(--radius) var(--radius) 0 0",
            borderTop: "1px solid var(--border)",
            borderLeft: "1px solid var(--border)",
            borderRight: "1px solid var(--border)",
          }}
        >
          {label}
        </div>
      )}
      <div
        className="flex flex-col items-center justify-center gap-4 p-8 md:flex-row md:flex-wrap"
        style={{
          background: dark ? "var(--code-background)" : "var(--card)",
          border: "1px solid var(--border)",
          borderRadius: label ? `0 0 var(--radius) var(--radius)` : "var(--radius)",
          minHeight: "120px",
          maxWidth: "100%",
          overflowX: "auto",
        }}
      >
        {children}
      </div>
    </div>
  );
}

interface CodeBlockProps {
  code: string;
  language?: string;
}

export function CodeBlock({ code, language = "tsx" }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div
      className="relative group"
      style={{
        background: "var(--code-background)",
        colorScheme: "dark",
        borderRadius: "var(--radius)",
        border: "1px solid var(--code-border)",
        overflow: "hidden",
        maxWidth: "100%",
        minWidth: 0,
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 py-2.5"
        style={{ borderBottom: "1px solid var(--code-border)" }}
      >
        <span
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: "0.6875rem",
            color: "var(--code-muted)",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
          }}
        >
          {language}
        </span>
        <button
          onClick={handleCopy}
          className="px-2 py-1 transition-all duration-150"
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: "0.6875rem",
            color: copied ? "var(--code-success)" : "var(--code-muted)",
            background: "color-mix(in srgb, var(--code-foreground) 8%, transparent)",
            border: "none",
            borderRadius: "var(--radius)",
            cursor: "pointer",
          }}
          onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = "var(--code-foreground)")}
          onMouseLeave={e => {
            if (!copied) (e.currentTarget as HTMLElement).style.color = "var(--code-muted)";
          }}
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
      <pre
        className="overflow-x-auto p-4 m-0"
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: "0.8125rem",
          lineHeight: "1.7",
          color: "var(--code-foreground)",
          maxWidth: "100%",
        }}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

interface PropsTableRow {
  prop: string;
  type: string;
  default?: string;
  description: string;
  required?: boolean;
}

interface PropsTableProps {
  rows: PropsTableRow[];
}

export function PropsTable({ rows }: PropsTableProps) {
  const { pageId } = useContext(DocPageScope);
  return (
    <div
      style={{
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        overflowX: "auto",
        maxWidth: "100%",
        WebkitOverflowScrolling: "touch",
      }}
    >
      <table style={{ width: "100%", minWidth: "36rem", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ background: "var(--muted)" }}>
            {["Prop", "Type", "Default", "Description"].map(h => (
              <th
                key={h}
                style={{
                  padding: "8px 16px",
                  textAlign: "left",
                  fontFamily: "var(--font-sans)",
                  fontSize: "0.6875rem",
                  fontWeight: 600,
                  textTransform: "uppercase",
                  letterSpacing: "0.07em",
                  color: "var(--muted-foreground)",
                  borderBottom: "1px solid var(--border)",
                }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={row.prop}
              style={{
                background: i % 2 === 0 ? "var(--card)" : "transparent",
                borderBottom: i < rows.length - 1 ? "1px solid var(--border)" : "none",
              }}
            >
              <td style={{ padding: "10px 16px" }}>
                <code
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "0.8125rem",
                    color: "var(--primary)",
                  }}
                >
                  {row.prop}
                </code>
                {row.required && (
                  <span style={{ color: "var(--destructive)", marginLeft: "4px", fontSize: "0.75rem" }}>*</span>
                )}
              </td>
              <td style={{ padding: "10px 16px" }}>
                <code
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "0.75rem",
                    color: "var(--muted-foreground)",
                    background: "var(--muted)",
                    padding: "1px 5px",
                    borderRadius: "2px",
                  }}
                >
                  {row.type}
                </code>
              </td>
              <td style={{ padding: "10px 16px" }}>
                {row.default ? (
                  <code
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: "0.75rem",
                      color: "var(--muted-foreground)",
                    }}
                  >
                    {row.default}
                  </code>
                ) : (
                  <span style={{ color: "var(--muted-foreground)", fontSize: "0.8125rem" }}>—</span>
                )}
              </td>
              <td
                style={{
                  padding: "10px 16px",
                  fontFamily: "var(--font-sans)",
                  fontSize: "0.8125rem",
                  color: "var(--foreground)",
                  lineHeight: 1.5,
                }}
              >
                <EditableText id={propDescriptionKey(pageId, row.prop)} as="span">
                  {row.description}
                </EditableText>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

