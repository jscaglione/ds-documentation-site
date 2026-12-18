import { useEffect, useRef, useState, type CSSProperties, type ElementType, type KeyboardEvent, type ReactNode } from "react";

const EMPTY_OVERVIEW = "Imported from Figma. This page has no overview yet.";
const EMPTY_USAGE = "No usage notes yet.";

const titleStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "1.875rem",
  fontWeight: 600,
  letterSpacing: "-0.025em",
  color: "var(--foreground)",
  lineHeight: 1.2,
  margin: 0,
};

const ledeStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "1.0625rem",
  color: "var(--muted-foreground)",
  lineHeight: 1.65,
  margin: 0,
  maxWidth: "56ch",
};

const sectionTitleStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "1.25rem",
  fontWeight: 600,
  letterSpacing: "-0.015em",
  color: "var(--foreground)",
  margin: "0 0 0.5rem",
  scrollMarginTop: "80px",
};

const usageStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.9375rem",
  color: "var(--foreground)",
  lineHeight: 1.6,
  margin: 0,
  maxWidth: "62ch",
  whiteSpace: "pre-wrap",
};

export type ImportedProseSaveStatus = "idle" | "saving" | "saved" | "error";

interface ImportedComponentArticleProps {
  displayName: string;
  description: string;
  body: string;
  /** True only when edit mode is on and the viewer can edit. */
  editable: boolean;
  /** Bumps when a commit normalizes the text, so the field remounts with that text. */
  resetKey: number;
  saveStatus: ImportedProseSaveStatus;
  saveMessage: string;
  imageUrl?: string | null;
  /** Editor tools that sit under the overview, such as re-sync. */
  afterOverview?: ReactNode;
  /** Draft badge, publish, and other header controls. */
  meta?: ReactNode;
  onCommit: (field: "displayName" | "description" | "body", value: string) => void;
}

/**
 * DocPage / DocSection styling for an imported component.
 * DocPage itself is not used: it embeds Storybook on every /components path.
 */
export function ImportedComponentArticle({
  displayName,
  description,
  body,
  editable,
  resetKey,
  saveStatus,
  saveMessage,
  imageUrl,
  afterOverview,
  meta,
  onCommit,
}: ImportedComponentArticleProps) {
  const overview = description.trim() ? description : EMPTY_OVERVIEW;
  const usage = body.trim() ? body : EMPTY_USAGE;
  const showStatus = (editable && saveStatus !== "idle") || saveStatus === "error";

  return (
    <div>
      <div className="mb-10" style={{ paddingBottom: "2rem", borderBottom: "1px solid var(--border)" }}>
        <div className="flex items-start gap-3 flex-wrap mb-3">
          <h1 style={titleStyle}>
            <InlineDocText
              key={`title-${resetKey}`}
              value={displayName}
              editable={editable}
              label="Title"
              placeholder="Title"
              singleLine
              onCommit={value => onCommit("displayName", value)}
            />
          </h1>
          {meta}
        </div>
        <InlineDocText
          key={`overview-${resetKey}`}
          as="p"
          value={editable ? description : overview}
          editable={editable}
          label="Overview"
          placeholder="Overview"
          style={ledeStyle}
          onCommit={value => onCommit("description", value)}
        />
      </div>

      {afterOverview && <div className="mb-8">{afterOverview}</div>}

      {imageUrl && (
        <img
          src={imageUrl}
          alt=""
          style={{
            maxWidth: "100%",
            height: "auto",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--muted)",
          }}
        />
      )}

      <section className={imageUrl ? "mt-8" : undefined}>
        <h2 id="usage" style={sectionTitleStyle}>
          Usage
        </h2>
        <InlineDocText
          key={`usage-${resetKey}`}
          as="p"
          value={editable ? body : usage}
          editable={editable}
          label="Usage notes"
          placeholder="Usage notes. This text stays when Figma data is refreshed."
          style={body.trim() || editable ? usageStyle : { ...usageStyle, color: "var(--muted-foreground)" }}
          onCommit={value => onCommit("body", value)}
        />
      </section>

      {showStatus && saveMessage && (
        <p
          role="status"
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.8125rem",
            lineHeight: 1.5,
            margin: "0.75rem 0 0",
            color: saveStatus === "error" ? "var(--danger-foreground)" : "var(--muted-foreground)",
          }}
        >
          {saveMessage}
        </p>
      )}
    </div>
  );
}

function InlineDocText({
  as: Tag = "span",
  value,
  editable,
  label,
  placeholder,
  singleLine = false,
  style,
  onCommit,
}: {
  as?: ElementType;
  value: string;
  editable: boolean;
  label: string;
  placeholder: string;
  singleLine?: boolean;
  style?: CSSProperties;
  onCommit: (value: string) => void;
}) {
  if (!editable) {
    return (
      // @ts-ignore — dynamic tag
      <Tag data-doc-field={label} style={style}>
        {value}
      </Tag>
    );
  }

  return (
    <EditableDocText
      Tag={Tag}
      value={value}
      label={label}
      placeholder={placeholder}
      singleLine={singleLine}
      style={style}
      onCommit={onCommit}
    />
  );
}

function EditableDocText({
  Tag,
  value,
  label,
  placeholder,
  singleLine,
  style,
  onCommit,
}: {
  Tag: ElementType;
  value: string;
  label: string;
  placeholder: string;
  singleLine: boolean;
  style?: CSSProperties;
  onCommit: (value: string) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const focused = useRef(false);
  const [empty, setEmpty] = useState(value.trim().length === 0);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (ref.current) ref.current.textContent = value;
  }, []);

  function commit() {
    onCommit(ref.current?.textContent ?? "");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.currentTarget.blur();
      return;
    }
    if (!singleLine || event.key !== "Enter") return;
    // Enter confirms an IME candidate. Don't blur that keystroke.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    event.currentTarget.blur();
  }

  function paint(active: boolean, hover: boolean) {
    const el = ref.current;
    if (!el) return;
    if (active) {
      el.style.background = "color-mix(in srgb, var(--primary) 4%, transparent)";
      el.style.boxShadow = "0 0 0 2px color-mix(in srgb, var(--primary) 20%, transparent)";
      el.style.outline = "none";
      el.style.borderRadius = "3px";
      return;
    }
    el.style.background = "transparent";
    el.style.boxShadow = "none";
    el.style.outline = hover ? "1px dashed color-mix(in srgb, var(--primary) 35%, transparent)" : "none";
    el.style.outlineOffset = hover ? "2px" : "";
    el.style.borderRadius = hover ? "3px" : "";
  }

  return (
    <span style={{ position: "relative", display: singleLine ? "inline-block" : "block", maxWidth: "100%" }}>
      {empty && !active && (
        <span
          aria-hidden
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            right: 0,
            color: "var(--muted-foreground)",
            pointerEvents: "none",
            fontFamily: style?.fontFamily ?? "inherit",
            fontSize: style?.fontSize,
            fontWeight: style?.fontWeight,
            letterSpacing: style?.letterSpacing,
            lineHeight: style?.lineHeight,
            whiteSpace: singleLine ? "nowrap" : "pre-wrap",
          }}
        >
          {placeholder}
        </span>
      )}
      {/* @ts-ignore — dynamic tag + contentEditable */}
      <Tag
        ref={ref}
        data-doc-field={label}
        contentEditable
        suppressContentEditableWarning
        spellCheck
        role="textbox"
        aria-label={label}
        aria-multiline={singleLine ? undefined : true}
        style={{
          ...style,
          display: singleLine ? "inline-block" : "block",
          cursor: "text",
          outline: "none",
          minWidth: singleLine ? "8ch" : undefined,
          minHeight: singleLine ? "1.2em" : "2.6em",
          whiteSpace: singleLine ? undefined : "pre-wrap",
          caretColor: "var(--primary)",
          transition: "background 0.1s, box-shadow 0.1s",
        }}
        onInput={() => setEmpty((ref.current?.textContent ?? "").trim().length === 0)}
        onFocus={() => {
          focused.current = true;
          setActive(true);
          paint(true, false);
        }}
        onBlur={() => {
          focused.current = false;
          setActive(false);
          setEmpty((ref.current?.textContent ?? "").trim().length === 0);
          paint(false, false);
          commit();
        }}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => {
          if (!focused.current) paint(false, true);
        }}
        onMouseLeave={() => {
          if (!focused.current) paint(false, false);
        }}
      />
    </span>
  );
}
