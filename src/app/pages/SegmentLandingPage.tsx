import { useSegment } from "../contexts/SegmentContext";
import { useEditMode } from "../contexts/EditModeContext";
import { EditableText } from "../components/EditableText";
import { fieldEditKey, navLabelId, navSectionId } from "../lib/docEdits";
import { addedNavGroupsFromEdits, resolveSegmentNav } from "../lib/addedNavGroups";
import { navOrderFromEdits, orderedSectionPages, pagePath } from "../lib/navOrder";
import { Link } from "react-router";

export function SegmentLandingPage() {
  const { activeSegment } = useSegment();
  const { isEditing, getContent, addedNavItems } = useEditMode();
  const color = activeSegment.color;
  const pageId = `segment-${activeSegment.id}`;
  const order = navOrderFromEdits({ "nav-order": getContent("nav-order", "") });
  const nav = resolveSegmentNav(
    activeSegment.nav,
    activeSegment.id,
    addedNavGroupsFromEdits({ "nav-added-groups": getContent("nav-added-groups", "") }),
    order,
  );

  // First non-overview nav items across all sections for quick links
  const quickLinks = nav
    .flatMap(s => orderedSectionPages(activeSegment.id, s, addedNavItems, order).map(page => ({
      path: pagePath(page),
      label: page.kind === "builtin"
        ? page.item.label
        : getContent(`nav-label-added-${page.id}`, "New page"),
    })))
    .filter(item => item.path !== activeSegment.defaultPath)
    .slice(0, 6);

  return (
    <div>
      {/* Header */}
      <div className="mb-10" style={{ paddingBottom: "2rem", borderBottom: "1px solid var(--border)" }}>
        <div
          className="inline-flex items-center gap-2 mb-5 px-2.5 py-1"
          style={{
            background: `color-mix(in srgb, ${color} 10%, transparent)`,
            borderRadius: "var(--radius)",
          }}
        >
          <span
            style={{
              width: "6px",
              height: "6px",
              borderRadius: "50%",
              background: color,
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "0.6875rem",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.07em",
              color,
            }}
          >
            <EditableText id={fieldEditKey(pageId, "kicker")} as="span">
              {`${activeSegment.label} Platform`}
            </EditableText>
          </span>
        </div>

        <h1
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "2.25rem",
            fontWeight: 700,
            letterSpacing: "-0.03em",
            lineHeight: 1.15,
            color: "var(--foreground)",
            margin: "0 0 1rem",
          }}
        >
          <EditableText id={fieldEditKey(pageId, "title")} as="span">
            {`${activeSegment.label} Design System`}
          </EditableText>
        </h1>
        <EditableText
          id={fieldEditKey(pageId, "description")}
          as="p"
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "1.0625rem",
            color: "var(--muted-foreground)",
            lineHeight: 1.65,
            margin: 0,
            maxWidth: "52ch",
          }}
        >
          {nav.some(section => ["Foundations", "Components", "Resources"].includes(section.title))
            ? `${activeSegment.description.replace(/\.$/, "")}. Browse foundations, components, and the changelog for this design system.`
            : activeSegment.description.replace(/\.?$/, ".")}
        </EditableText>
      </div>

      {/* Quick links */}
      {quickLinks.length > 0 && (
      <div className="mb-10">
        <h2
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "1rem",
            fontWeight: 600,
            letterSpacing: "-0.01em",
            color: "var(--foreground)",
            margin: "0 0 12px",
          }}
        >
          <EditableText id={fieldEditKey(pageId, "jump-in")} as="span">
            Jump in
          </EditableText>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {quickLinks.map(item => (
            <Link
              key={item.path}
              to={item.path}
              className="flex items-center gap-3 px-4 py-3 no-underline transition-all duration-100"
              style={{
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius)",
                color: "inherit",
              }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLElement).style.borderColor = color;
                (e.currentTarget as HTMLElement).style.background = `color-mix(in srgb, ${color} 4%, var(--card))`;
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLElement).style.borderColor = "var(--border)";
                (e.currentTarget as HTMLElement).style.background = "var(--card)";
              }}
              onClick={event => {
                if (isEditing) event.preventDefault();
              }}
            >
              <span
                style={{
                  width: "6px",
                  height: "6px",
                  borderRadius: "50%",
                  background: color,
                  flexShrink: 0,
                  opacity: 0.6,
                }}
              />
              <span
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "0.875rem",
                  fontWeight: 500,
                  color: "var(--foreground)",
                }}
              >
                <EditableText id={navLabelId(item.path)} as="span">
                  {item.label}
                </EditableText>
              </span>
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className="ml-auto"
                style={{ color: "var(--muted-foreground)" }}
              >
                <path d="M9 18l6-6-6-6" />
              </svg>
            </Link>
          ))}
        </div>
      </div>
      )}

      {/* Sections overview */}
      {nav.length > 0 && (
      <div>
        <h2
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "1rem",
            fontWeight: 600,
            letterSpacing: "-0.01em",
            color: "var(--foreground)",
            margin: "0 0 12px",
          }}
        >
          <EditableText id={fieldEditKey(pageId, "sections")} as="span">
            Sections
          </EditableText>
        </h2>
        <div
          style={{
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            overflow: "hidden",
          }}
        >
          {nav.map((section, i) => (
            <div
              key={section.title}
              className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-start md:gap-4"
              style={{
                borderBottom: i < nav.length - 1 ? "1px solid var(--border)" : "none",
                background: i % 2 === 0 ? "var(--card)" : "transparent",
              }}
            >
              <div className="md:w-[136px] md:shrink-0" style={{ paddingTop: "2px" }}>
                <span
                  style={{
                    fontFamily: "var(--font-sans)",
                    fontSize: "0.8125rem",
                    fontWeight: 500,
                    color: "var(--foreground)",
                  }}
                >
                  <EditableText id={navSectionId(activeSegment.id, section.title)} as="span">
                    {section.title}
                  </EditableText>
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {orderedSectionPages(activeSegment.id, section, addedNavItems, order).map(page => {
                  const item = {
                    path: pagePath(page),
                    label: page.kind === "builtin"
                      ? page.item.label
                      : getContent(`nav-label-added-${page.id}`, "New page"),
                  };
                  return (
                  <Link
                    key={item.path}
                    to={item.path}
                    style={{
                      fontFamily: "var(--font-sans)",
                      fontSize: "0.8125rem",
                      color,
                      textDecoration: "none",
                      background: `color-mix(in srgb, ${color} 8%, transparent)`,
                      padding: "2px 8px",
                      borderRadius: "var(--radius)",
                    }}
                    onMouseEnter={e => ((e.currentTarget as HTMLElement).style.background = `color-mix(in srgb, ${color} 16%, transparent)`)}
                    onMouseLeave={e => ((e.currentTarget as HTMLElement).style.background = `color-mix(in srgb, ${color} 8%, transparent)`)}
                    onClick={event => {
                      if (isEditing) event.preventDefault();
                    }}
                  >
                    {getContent(navLabelId(item.path), item.label)}
                  </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      )}
    </div>
  );
}
