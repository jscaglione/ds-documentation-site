import { ChevronRight } from "lucide-react";
import { Link, useLocation } from "react-router";
import { useSegment } from "../contexts/SegmentContext";
import { useEditMode } from "../contexts/EditModeContext";
import { breadcrumbTrail, pageNeighbors } from "../lib/navTrail";
import { addedNavGroupsFromEdits, resolveSegmentNav } from "../lib/addedNavGroups";
import { navOrderFromEdits } from "../lib/navOrder";

export function BreadcrumbNav() {
  const location = useLocation();
  const { activeSegment } = useSegment();
  const { getContent, addedNavItems } = useEditMode();
  const nav = resolveSegmentNav(
    activeSegment.nav,
    activeSegment.id,
    addedNavGroupsFromEdits({ "nav-added-groups": getContent("nav-added-groups", "") }),
    navOrderFromEdits({ "nav-order": getContent("nav-order", "") }),
  );
  const breadcrumbs = breadcrumbTrail(
    location.pathname,
    activeSegment.id,
    nav,
    addedNavItems,
    getContent,
  );

  if (breadcrumbs.length === 0) return null;

  return (
    <nav className="flex items-center gap-1 mb-6" aria-label="Breadcrumb">
      {breadcrumbs.map((crumb, i) => (
        <span key={crumb.path + i} className="flex items-center gap-1">
          {i > 0 && <ChevronRight size={11} style={{ color: "var(--muted-foreground)" }} />}
          {i === breadcrumbs.length - 1 ? (
            <span
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "0.8125rem",
                color: "var(--foreground)",
                fontWeight: 500,
              }}
            >
              {crumb.label}
            </span>
          ) : (
            <Link
              to={crumb.path === "#" ? location.pathname : crumb.path}
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "0.8125rem",
                color: "var(--muted-foreground)",
                textDecoration: "none",
              }}
              onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = "var(--foreground)")}
              onMouseLeave={e => ((e.currentTarget as HTMLElement).style.color = "var(--muted-foreground)")}
            >
              {crumb.label}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}

export function PageNavigation({ pathname }: { pathname: string }) {
  const { activeSegment } = useSegment();
  const { getContent, addedNavItems } = useEditMode();
  const order = navOrderFromEdits({ "nav-order": getContent("nav-order", "") });
  const nav = resolveSegmentNav(
    activeSegment.nav,
    activeSegment.id,
    addedNavGroupsFromEdits({ "nav-added-groups": getContent("nav-added-groups", "") }),
    order,
  );
  const { prev, next } = pageNeighbors(pathname, nav, getContent, addedNavItems, activeSegment.id, order);

  if (!prev && !next) return null;

  return (
    <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      {prev ? (
        <Link
          to={prev.path}
          className="group flex flex-col gap-1 no-underline"
          style={{ color: "inherit" }}
        >
          <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--muted-foreground)" }}>
            ← Previous
          </span>
          <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.9375rem", fontWeight: 500, color: "var(--primary)" }}>
            {prev.label}
          </span>
        </Link>
      ) : <div />}

      {next ? (
        <Link
          to={next.path}
          className="group flex flex-col gap-1 no-underline text-right"
          style={{ color: "inherit" }}
        >
          <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--muted-foreground)" }}>
            Next →
          </span>
          <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.9375rem", fontWeight: 500, color: "var(--primary)" }}>
            {next.label}
          </span>
        </Link>
      ) : <div />}
    </div>
  );
}
