import { useState, useEffect, useRef, useLayoutEffect, CSSProperties, MutableRefObject, RefObject, type DragEvent } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import { ArrowDown, ArrowUp, ChevronDown, Github, GripVertical, LogIn, LogOut, Menu, Settings, X } from "lucide-react";
import { ThemeControl } from "./ThemeControl";
import { useSegment } from "../contexts/SegmentContext";
import { useEditMode } from "../contexts/EditModeContext";
import { useAuth } from "../contexts/AuthContext";
import { EditableText } from "./EditableText";
import { navLabelId, navSectionId } from "../lib/docEdits";
import {
  planAddPage,
  resolveSegmentNav,
  sectionHasVisiblePages,
} from "../lib/addedNavGroups";
import { hiddenNavKey, planAfterHidingNavItem, planAfterRemovingDraft } from "../lib/navDeletion";
import { addedPagePath } from "../lib/addedPageSlug";
import {
  emptyNavOrder,
  moveNavGroup,
  moveNavPage,
  orderedSectionPages,
  reorderNavGroup,
  reorderNavPage,
  visibleSidebarPages,
  type NavMoveDirection,
  type SidebarPage,
} from "../lib/navOrder";
import { useMainNavigation } from "../contexts/MainNavigationContext";
import { SearchField } from "./ComponentSearch";
import { NavLayout, readNavLayout, usePrefersReducedMotion } from "../hooks/useNavLayout";
import { useOverlayDialog } from "../hooks/useOverlayDialog";
import { sidebarUpdatedText, sidebarVersionText } from "../lib/release";
import { BetaPill } from "./VersionBadge";

/**
 * Inline rename input — mounts focused with cursor at end.
 * Stops click propagation so the parent nav-row doesn't navigate while typing.
 */
function RenameInput({
  initialValue,
  onCommit,
}: {
  initialValue: string;
  onCommit: (text: string) => void;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.textContent = initialValue;
    ref.current.focus();
    const range = document.createRange();
    const sel = window.getSelection();
    if (sel) {
      range.selectNodeContents(ref.current);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }, []);
  return (
    <span
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      onClick={e => e.stopPropagation()}
      style={{
        flex: 1,
        fontFamily: "var(--font-sans)",
        fontSize: "0.8125rem",
        fontWeight: 400,
        outline: "none",
        caretColor: "var(--primary)",
        background: "color-mix(in srgb, var(--primary) 5%, transparent)",
        borderRadius: "3px",
        padding: "1px 3px",
        boxShadow: "0 0 0 2px color-mix(in srgb, var(--primary) 20%, transparent)",
        minWidth: "1ch",
      }}
      onBlur={e => onCommit(e.currentTarget.textContent || "")}
      onKeyDown={e => {
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}

function iconControlStyle(): CSSProperties {
  return {
    width: "16px",
    height: "16px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "none",
    border: "1px solid var(--border)",
    borderRadius: "2px",
    cursor: "pointer",
    flexShrink: 0,
    color: "var(--muted-foreground)",
    padding: 0,
  };
}

function MoveButtons({
  label,
  disableUp,
  disableDown,
  onMove,
}: {
  label: string;
  disableUp: boolean;
  disableDown: boolean;
  onMove: (direction: NavMoveDirection) => void;
}) {
  return (
    <>
      <button
        type="button"
        title={`Move ${label} up`}
        aria-label={`Move ${label} up`}
        disabled={disableUp}
        onClick={event => {
          event.stopPropagation();
          if (!disableUp) onMove("up");
        }}
        style={{ ...iconControlStyle(), opacity: disableUp ? 0.35 : 1, cursor: disableUp ? "default" : "pointer" }}
      >
        <ArrowUp size={10} />
      </button>
      <button
        type="button"
        title={`Move ${label} down`}
        aria-label={`Move ${label} down`}
        disabled={disableDown}
        onClick={event => {
          event.stopPropagation();
          if (!disableDown) onMove("down");
        }}
        style={{ ...iconControlStyle(), opacity: disableDown ? 0.35 : 1, cursor: disableDown ? "default" : "pointer" }}
      >
        <ArrowDown size={10} />
      </button>
    </>
  );
}

function DragHandle({
  label,
  onDragStart,
}: {
  label: string;
  onDragStart: (event: DragEvent<HTMLSpanElement>) => void;
}) {
  return (
    <span
      draggable
      title={`Drag to reorder ${label}`}
      aria-label={`Drag to reorder ${label}`}
      onClick={event => event.stopPropagation()}
      onDragStart={event => {
        event.stopPropagation();
        onDragStart(event);
      }}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: "14px",
        flexShrink: 0,
        cursor: "grab",
        color: "var(--muted-foreground)",
        touchAction: "none",
        userSelect: "none",
        WebkitUserSelect: "none",
      }}
    >
      <GripVertical size={12} />
    </span>
  );
}

/** Minus icon button — stops propagation so parent row click (navigate) doesn't fire. */
function DeleteButton({ onClick, title }: { onClick: () => void; title: string }) {
  return (
    <button
      onClick={e => { e.stopPropagation(); onClick(); }}
      title={title}
      style={{
        width: "16px",
        height: "16px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "none",
        border: "1px solid var(--border)",
        borderRadius: "2px",
        cursor: "pointer",
        flexShrink: 0,
        color: "var(--muted-foreground)",
        padding: 0,
        transition: "all 0.1s ease",
      }}
      onMouseEnter={e => {
        const el = e.currentTarget as HTMLElement;
        el.style.background = "var(--danger-muted)";
        el.style.borderColor = "var(--destructive)";
        el.style.color = "var(--destructive)";
      }}
      onMouseLeave={e => {
        const el = e.currentTarget as HTMLElement;
        el.style.background = "none";
        el.style.borderColor = "var(--border)";
        el.style.color = "var(--muted-foreground)";
      }}
    >
      <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
    </button>
  );
}

interface SidebarProps {
  layout: NavLayout;
  isOpen: boolean;
  expandSection: string | null;
  onClose: () => void;
  onOpen: (sectionTitle: string | null) => void;
  returnFocusRef: MutableRefObject<HTMLElement | null>;
  menuButtonRef: RefObject<HTMLButtonElement>;
}

function sectionInitials(title: string) {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return title.slice(0, 2).toUpperCase();
}

function railButtonStyle(active: boolean, accentColor: string): CSSProperties {
  return {
    width: 44,
    height: 44,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    border: "none",
    cursor: "pointer",
    borderRadius: "var(--radius)",
    background: active ? `color-mix(in srgb, ${accentColor} 12%, transparent)` : "transparent",
    color: active ? accentColor : "var(--sidebar-foreground)",
    fontFamily: "var(--font-sans)",
    fontSize: "0.6875rem",
    fontWeight: 600,
    letterSpacing: "0.04em",
  };
}

const drawerLinkStyle: CSSProperties = {
  minHeight: 44,
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "0 10px",
  width: "100%",
  background: "transparent",
  border: "none",
  borderRadius: "var(--radius)",
  cursor: "pointer",
  color: "var(--sidebar-foreground)",
  fontFamily: "var(--font-sans)",
  fontSize: "0.8125rem",
  textDecoration: "none",
  textAlign: "left",
};

export function Sidebar({
  layout,
  isOpen,
  expandSection,
  onClose,
  onOpen,
  returnFocusRef,
  menuButtonRef,
}: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { activeSegment, setActiveSegment } = useSegment();
  const { visibleSystems } = useMainNavigation();
  const asideRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const reduceMotion = usePrefersReducedMotion();
  // Phone CSS can hide a stale desktop/rail sidebar even if `layout` has not
  // caught up yet. Treat an open panel on a narrow viewport as a dialog.
  const phoneViewport = typeof window !== "undefined" && readNavLayout() === "drawer";
  const dialogActive = isOpen && (layout !== "full" || phoneViewport);

  useOverlayDialog({
    active: dialogActive,
    containerRef: asideRef,
    returnFocusRef,
    onClose,
    alsoFocusRef: layout === "drawer" || phoneViewport ? menuButtonRef : undefined,
  });

  useLayoutEffect(() => {
    const aside = asideRef.current;
    if (aside) {
      const hide = (layout === "drawer" || phoneViewport) && !isOpen;
      if (hide) aside.setAttribute("inert", "");
      else aside.removeAttribute("inert");
    }
    const rail = railRef.current;
    if (rail) {
      if (layout === "rail" && isOpen) rail.setAttribute("inert", "");
      else rail.removeAttribute("inert");
    }
  }, [layout, isOpen, phoneViewport]);
  const {
    isEditing, setIsEditing, getContent, setContent,
    hiddenNavItems, hideNavItem,
    addedNavItems, addNavItem, removeAddedNavItem,
    addedNavGroups, addNavGroup, removeNavGroup,
    navOrder, setNavOrder,
  } = useEditMode();
  const order = navOrder ?? emptyNavOrder();
  const effectiveNav = resolveSegmentNav(activeSegment.nav, activeSegment.id, addedNavGroups ?? [], order);
  const hasVisiblePages = sectionHasVisiblePages({
    segmentId: activeSegment.id,
    nav: effectiveNav,
    hiddenNavItems,
    addedNavItems,
  });
  const { session, canEdit, isAdmin, signOut } = useAuth();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  // edit id of the item currently being renamed (double-click to rename)
  const [renamingEditId, setRenamingEditId] = useState<string | null>(null);
  const [reorderStatus, setReorderStatus] = useState("");
  const dragRef = useRef<{ kind: "group"; title: string } | { kind: "page"; title: string; ref: string } | null>(null);

  useEffect(() => { setCollapsed({}); setRenamingEditId(null); }, [activeSegment.id]);

  useEffect(() => {
    if (layout !== "rail" || !isOpen || !expandSection) return;
    const next: Record<string, boolean> = {};
    for (const section of effectiveNav) next[section.title] = section.title !== expandSection;
    setCollapsed(next);
  }, [layout, isOpen, expandSection, activeSegment, effectiveNav]);

  function toggleSection(title: string) {
    setCollapsed(prev => ({ ...prev, [title]: !prev[title] }));
  }

  function isSectionActive(sectionItems: { path: string }[]) {
    return sectionItems.some(item =>
      item.path === "/" ? location.pathname === "/" : location.pathname.startsWith(item.path)
    );
  }

  function isItemActive(path: string) {
    return path === "/" ? location.pathname === "/" : location.pathname === path;
  }

  function hideBuiltInPage(path: string) {
    const plan = planAfterHidingNavItem(location.pathname, activeSegment.id, path, {
      hiddenNavItems,
      addedNavItems,
      addedNavGroups,
      navOrder: order,
      activeSegmentId: activeSegment.id,
    });
    hideNavItem(activeSegment.id, path);
    if (plan) navigate(plan.to, { replace: plan.replace });
  }

  function removeDraftPage(id: string) {
    const plan = planAfterRemovingDraft(location.pathname, id, {
      hiddenNavItems,
      addedNavItems,
      addedNavGroups,
      navOrder: order,
      activeSegmentId: activeSegment.id,
    });
    removeAddedNavItem(id);
    if (plan) navigate(plan.to, { replace: plan.replace });
  }

  function announceReorder(message: string) {
    setReorderStatus("");
    window.setTimeout(() => setReorderStatus(message), 20);
  }

  function groupTitles() {
    return effectiveNav.map(section => section.title);
  }

  function pageRefs(sectionTitle: string) {
    const section = effectiveNav.find(entry => entry.title === sectionTitle);
    if (!section) return [];
    return orderedSectionPages(activeSegment.id, section, addedNavItems, order).map(page => page.ref);
  }

  function hiddenPageRefs(sectionTitle: string) {
    const section = effectiveNav.find(entry => entry.title === sectionTitle);
    if (!section) return [];
    return orderedSectionPages(activeSegment.id, section, addedNavItems, order)
      .filter(page => page.kind === "builtin" && hiddenNavItems.has(hiddenNavKey(activeSegment.id, page.item.path)))
      .map(page => page.ref);
  }

  function moveGroup(title: string, direction: NavMoveDirection) {
    const titles = groupTitles();
    const next = moveNavGroup(order, activeSegment.id, titles, title, direction);
    setNavOrder?.(next);
    announceReorder(`Moved ${title} ${direction}`);
  }

  function movePage(sectionTitle: string, ref: string, label: string, direction: NavMoveDirection) {
    const next = moveNavPage(
      order,
      activeSegment.id,
      sectionTitle,
      pageRefs(sectionTitle),
      ref,
      direction,
      hiddenPageRefs(sectionTitle),
    );
    setNavOrder?.(next);
    announceReorder(`Moved ${label} ${direction}`);
  }

  function dropGroup(targetTitle: string) {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.kind !== "group" || drag.title === targetTitle) return;
    setNavOrder?.(reorderNavGroup(order, activeSegment.id, groupTitles(), drag.title, targetTitle));
    announceReorder(`Moved ${drag.title}`);
  }

  function dropPage(sectionTitle: string, targetRef: string) {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.kind !== "page" || drag.title !== sectionTitle || drag.ref === targetRef) return;
    setNavOrder?.(reorderNavPage(order, activeSegment.id, sectionTitle, pageRefs(sectionTitle), drag.ref, targetRef));
    announceReorder("Moved page");
  }

  const accentColor = activeSegment.color;

  const showPanel = layout !== "rail" || isOpen || phoneViewport;
  const asideClass = layout === "full"
    ? "docs-sidebar fixed bottom-0 left-0 z-40 w-60 overflow-hidden flex flex-col transition-transform duration-200 md:translate-x-0"
    : layout === "rail"
      ? "docs-sidebar fixed bottom-0 left-0 z-40 w-60 overflow-hidden flex flex-col"
      : "docs-sidebar fixed bottom-0 left-0 z-40 w-[min(18.5rem,calc(100vw-3rem))] overflow-hidden flex flex-col";

  return (
    <>
      {dialogActive && (
        <div
          className="docs-nav-overlay fixed inset-0 z-30"
          style={{ background: "rgba(14,15,22,0.45)" }}
          onClick={onClose}
        />
      )}

      {layout === "rail" && (
        <nav
          ref={railRef}
          aria-label="Sections"
          className="docs-nav-rail fixed bottom-0 left-0 z-40 flex w-14 flex-col items-center gap-1 overflow-y-auto py-2"
          style={{
            top: "96px",
            background: isEditing
              ? "color-mix(in srgb, #F59E0B 2.5%, var(--sidebar))"
              : "var(--sidebar)",
            borderRight: "1px solid var(--sidebar-border)",
          }}
        >
          <button
            type="button"
            aria-label="Expand navigation"
            aria-expanded={isOpen}
            aria-controls="docs-nav"
            onClick={event => {
              returnFocusRef.current = event.currentTarget;
              onOpen(null);
            }}
            style={railButtonStyle(false, accentColor)}
          >
            <Menu size={18} />
          </button>
          {effectiveNav.map(section => {
            const sectionEditId = navSectionId(activeSegment.id, section.title);
            const label = getContent(sectionEditId, section.title);
            const visibleItems = section.items.filter(
              item => !hiddenNavItems.has(`${activeSegment.id}:${item.path}`),
            );
            const active = isSectionActive(visibleItems);
            return (
              <button
                key={section.title}
                type="button"
                title={label}
                aria-label={`Show ${label}`}
                aria-current={active ? "true" : undefined}
                onClick={event => {
                  returnFocusRef.current = event.currentTarget;
                  onOpen(section.title);
                }}
                style={railButtonStyle(active, accentColor)}
              >
                {sectionInitials(label)}
              </button>
            );
          })}
        </nav>
      )}

      {showPanel && (
      <aside
        ref={asideRef}
        id={layout === "full" && !phoneViewport ? undefined : "docs-nav"}
        role={dialogActive ? "dialog" : undefined}
        aria-modal={dialogActive ? true : undefined}
        aria-label={layout === "full" && !phoneViewport ? undefined : "Documentation"}
        aria-hidden={(layout === "drawer" || phoneViewport) && !isOpen ? true : undefined}
        tabIndex={layout === "full" && !phoneViewport ? undefined : -1}
        data-open={isOpen ? "true" : "false"}
        className={asideClass}
        style={{
          top: layout === "drawer" || phoneViewport ? "56px" : "96px",
          background: isEditing
            ? `color-mix(in srgb, #F59E0B 2.5%, var(--sidebar))`
            : "var(--sidebar)",
          borderRight: "1px solid var(--sidebar-border)",
          boxShadow: layout === "rail" ? "0 8px 28px rgba(14,15,22,0.12)" : undefined,
          transform: layout === "drawer" || phoneViewport
            ? (isOpen ? "translateX(0)" : "translateX(-100%)")
            : undefined,
          transition: layout === "full" || reduceMotion
            ? (layout === "full" ? "background 0.3s ease, transform 0.2s ease" : "none")
            : "background 0.3s ease, transform 0.2s ease",
        }}
      >
        {layout !== "full" && (
          <style>{`
            @media (max-width: 1023px) {
              #docs-nav nav a,
              #docs-nav nav button {
                min-height: 44px;
              }
            }
            @media (prefers-reduced-motion: reduce) {
              #docs-nav, .docs-nav-overlay { transition: none !important; }
            }
          `}</style>
        )}
        {layout === "drawer" ? (
          <div
            className="flex items-center gap-1 overflow-x-auto overflow-y-hidden px-2"
            style={{ borderBottom: "1px solid var(--sidebar-border)", minHeight: 52 }}
          >
            {visibleSystems.map(segment => {
              const isActive = segment.id === activeSegment.id;
              return (
                <button
                  key={segment.id}
                  type="button"
                  onClick={() => {
                    setActiveSegment(segment);
                    navigate(segment.defaultPath);
                  }}
                  style={{
                    minHeight: 44,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "0 12px",
                    flexShrink: 0,
                    background: isActive ? `color-mix(in srgb, ${segment.color} 10%, transparent)` : "transparent",
                    color: isActive ? segment.color : "var(--muted-foreground)",
                    border: "none",
                    borderRadius: "var(--radius)",
                    cursor: "pointer",
                    fontFamily: "var(--font-sans)",
                    fontSize: "0.8125rem",
                    fontWeight: isActive ? 600 : 400,
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: segment.color, flexShrink: 0 }} />
                  {segment.label}
                </button>
              );
            })}
          </div>
        ) : (
        <div
          className="flex items-center gap-2 px-3 py-2"
          style={{
            borderBottom: "1px solid var(--sidebar-border)",
            background: `color-mix(in srgb, ${accentColor} 5%, var(--sidebar))`,
          }}
        >
          <span
            style={{
              width: "6px",
              height: "6px",
              borderRadius: "50%",
              background: accentColor,
              flexShrink: 0,
            }}
          />
          <EditableText
            id={`segment-label-${activeSegment.id}`}
            as="span"
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "0.75rem",
              fontWeight: 500,
              color: accentColor,
            }}
          >
            {activeSegment.label}
          </EditableText>

          {/* Edit mode badge */}
          {isEditing && (
            <span
              className="ml-auto"
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "0.5rem",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                color: "var(--warning-foreground)",
                background: "var(--warning-muted)",
                padding: "1px 5px",
                borderRadius: "2px",
              }}
            >
              Editing
            </span>
          )}
          {layout === "rail" && (
            <button
              type="button"
              aria-label="Collapse navigation"
              onClick={onClose}
              className="ml-auto"
              style={{
                width: 44,
                height: 44,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginRight: -6,
                background: "none",
                border: "none",
                cursor: "pointer",
                color: "var(--muted-foreground)",
                borderRadius: "var(--radius)",
                flexShrink: 0,
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>
        )}

        {/* Mobile search */}
        <div className="md:hidden px-3 py-2 border-b" style={{ borderColor: "var(--sidebar-border)" }}>
          <SearchField
            variant="sidebar"
            drawerOpen={layout !== "drawer" || isOpen}
            onOpenDrawer={() => onOpen(null)}
            onNavigate={onClose}
          />
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto py-4 px-2">
          {isEditing && !hasVisiblePages && (
            <div
              className="mx-1 mb-3 px-2.5 py-3"
              style={{
                border: "1px dashed var(--border)",
                borderRadius: "var(--radius)",
                background: "var(--card)",
              }}
            >
              <p
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "0.75rem",
                  color: "var(--muted-foreground)",
                  margin: "0 0 10px",
                  lineHeight: 1.5,
                }}
              >
                This section has no pages yet.
              </p>
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const plan = planAddPage({
                      segmentId: activeSegment.id,
                      nav: activeSegment.nav,
                      groups: addedNavGroups ?? [],
                    });
                    if (plan.createdGroup) {
                      addNavGroup(activeSegment.id, plan.sectionTitle, effectiveNav.map(section => section.title));
                    }
                    const newId = addNavItem(activeSegment.id, plan.sectionTitle);
                    setRenamingEditId(`nav-label-added-${newId}`);
                    navigate(`/drafts/${newId}`);
                  }}
                  className="flex items-center gap-1.5 h-8 w-full"
                  style={{
                    paddingLeft: "8px",
                    background: `color-mix(in srgb, ${accentColor} 8%, transparent)`,
                    border: "none",
                    cursor: "pointer",
                    borderRadius: "var(--radius)",
                    fontFamily: "var(--font-sans)",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    color: accentColor,
                  }}
                >
                  + Add page
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const title = addNavGroup(
                      activeSegment.id,
                      "New group",
                      effectiveNav.map(section => section.title),
                    );
                    setRenamingEditId(navSectionId(activeSegment.id, title));
                  }}
                  className="flex items-center gap-1.5 h-8 w-full"
                  style={{
                    paddingLeft: "8px",
                    background: "none",
                    border: "1px solid var(--border)",
                    cursor: "pointer",
                    borderRadius: "var(--radius)",
                    fontFamily: "var(--font-sans)",
                    fontSize: "0.75rem",
                    color: "var(--foreground)",
                  }}
                >
                  + Add group
                </button>
              </div>
            </div>
          )}

          {isEditing && (
            <p
              role="status"
              aria-live="polite"
              style={{
                position: "absolute",
                width: 1,
                height: 1,
                overflow: "hidden",
                clipPath: "inset(50%)",
                whiteSpace: "nowrap",
              }}
            >
              {reorderStatus}
            </p>
          )}

          {effectiveNav.map((section, groupIndex) => {
            const isOpen = !collapsed[section.title];
            const sectionEditId = navSectionId(activeSegment.id, section.title);
            const orderedPages = orderedSectionPages(activeSegment.id, section, addedNavItems, order);
            const visiblePages = visibleSidebarPages(
              orderedPages,
              page => page.kind === "builtin" && hiddenNavItems.has(hiddenNavKey(activeSegment.id, page.item.path)),
            );
            const addedGroup = (addedNavGroups ?? []).some(
              group => group.segmentId === activeSegment.id && group.title === section.title,
            );
            if (!isEditing && visiblePages.length === 0) return null;
            const active = isSectionActive(
              visiblePages
                .filter((page): page is Extract<SidebarPage, { kind: "builtin" }> => page.kind === "builtin")
                .map(page => page.item),
            );
            const groupLabel = getContent(sectionEditId, section.title);

            return (
              <div
                key={section.title}
                className="mb-1"
                onDragOver={event => {
                  if (!isEditing) return;
                  event.preventDefault();
                }}
                onDrop={event => {
                  if (!isEditing) return;
                  event.preventDefault();
                  dropGroup(section.title);
                }}
              >
                <button
                  onClick={() => toggleSection(section.title)}
                  className="w-full flex items-center justify-between px-2.5 h-7 mb-0.5 transition-colors duration-100"
                  style={{ borderRadius: "var(--radius)" }}
                  onMouseEnter={e => (e.currentTarget.style.background = "var(--sidebar-accent)")}
                  onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
                >
                  <span className="flex items-center gap-1 min-w-0">
                    {isEditing && (
                      <DragHandle
                        label={groupLabel}
                        onDragStart={event => {
                          dragRef.current = { kind: "group", title: section.title };
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", section.title);
                        }}
                      />
                    )}
                    {isEditing ? (
                      <EditableText
                        id={sectionEditId}
                        as="span"
                        style={{
                          fontFamily: "var(--font-sans)",
                          fontSize: "0.6875rem",
                          fontWeight: 600,
                          textTransform: "uppercase",
                          letterSpacing: "0.07em",
                          color: active ? accentColor : "var(--muted-foreground)",
                        }}
                      >
                        {section.title}
                      </EditableText>
                    ) : (
                      <span
                        style={{
                          fontFamily: "var(--font-sans)",
                          fontSize: "0.6875rem",
                          fontWeight: 600,
                          textTransform: "uppercase",
                          letterSpacing: "0.07em",
                          color: active ? accentColor : "var(--muted-foreground)",
                        }}
                      >
                        {groupLabel}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-1">
                    {isEditing && (
                      <MoveButtons
                        label={groupLabel}
                        disableUp={groupIndex === 0}
                        disableDown={groupIndex === effectiveNav.length - 1}
                        onMove={direction => moveGroup(section.title, direction)}
                      />
                    )}
                    {isEditing && addedGroup && visiblePages.length === 0 && (
                      <DeleteButton
                        onClick={() => removeNavGroup?.(activeSegment.id, section.title)}
                        title="Remove this group"
                      />
                    )}
                    <ChevronDown
                      size={12}
                      style={{
                        color: "var(--muted-foreground)",
                        transform: isOpen ? "rotate(0deg)" : "rotate(-90deg)",
                        transition: "transform 0.15s ease",
                        flexShrink: 0,
                      }}
                    />
                  </span>
                </button>

                {isOpen && (
                  <ul className="mb-1">
                    {visiblePages.map((page, pageIndex) => {
                      const path = page.kind === "builtin" ? page.item.path : page.path;
                      const labelEditId = page.kind === "builtin" ? navLabelId(page.item.path) : `nav-label-added-${page.id}`;
                      const fallbackLabel = page.kind === "builtin" ? page.item.label : "New page";
                      const label = getContent(labelEditId, fallbackLabel);
                      const itemActive = page.kind === "builtin" ? isItemActive(path) : location.pathname === path;
                      const isRenaming = isEditing && renamingEditId === labelEditId;

                      if (isEditing) {
                        return (
                          <li
                            key={page.ref}
                            onDragOver={event => event.preventDefault()}
                            onDrop={event => {
                              event.preventDefault();
                              event.stopPropagation();
                              dropPage(section.title, page.ref);
                            }}
                          >
                            <div
                              className="flex items-center gap-1 h-8 w-full cursor-pointer select-none"
                              style={{
                                paddingLeft: "10px",
                                paddingRight: "6px",
                                borderRadius: "var(--radius)",
                                background: itemActive
                                  ? `color-mix(in srgb, ${accentColor} 8%, transparent)`
                                  : "transparent",
                                borderLeft: itemActive ? `2px solid ${accentColor}` : "2px solid transparent",
                                transition: "background 0.1s",
                              }}
                              onClick={() => navigate(path)}
                              onMouseEnter={e => {
                                if (!itemActive)
                                  (e.currentTarget as HTMLElement).style.background = "var(--sidebar-accent)";
                              }}
                              onMouseLeave={e => {
                                if (!itemActive)
                                  (e.currentTarget as HTMLElement).style.background = "transparent";
                              }}
                            >
                              {!isRenaming && (
                                <DragHandle
                                  label={label}
                                  onDragStart={event => {
                                    dragRef.current = { kind: "page", title: section.title, ref: page.ref };
                                    event.dataTransfer.effectAllowed = "move";
                                    event.dataTransfer.setData("text/plain", page.ref);
                                  }}
                                />
                              )}
                              {isRenaming ? (
                                <RenameInput
                                  initialValue={label}
                                  onCommit={(text) => {
                                    setContent(labelEditId, text);
                                    setRenamingEditId(null);
                                  }}
                                />
                              ) : (
                                <span
                                  style={{
                                    flex: 1,
                                    fontFamily: "var(--font-sans)",
                                    fontSize: "0.8125rem",
                                    fontWeight: itemActive ? 500 : 400,
                                    color: itemActive ? accentColor : "var(--sidebar-foreground)",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                  }}
                                  onDoubleClick={e => {
                                    e.stopPropagation();
                                    setRenamingEditId(labelEditId);
                                  }}
                                  title="Double-click to rename"
                                >
                                  {label}
                                </span>
                              )}
                              {!isRenaming && (
                                <>
                                  <MoveButtons
                                    label={label}
                                    disableUp={pageIndex === 0}
                                    disableDown={pageIndex === visiblePages.length - 1}
                                    onMove={direction => movePage(section.title, page.ref, label, direction)}
                                  />
                                  <DeleteButton
                                    onClick={() => page.kind === "builtin" ? hideBuiltInPage(page.item.path) : removeDraftPage(page.id)}
                                    title={page.kind === "builtin" ? "Remove from sidebar" : "Remove this page"}
                                  />
                                </>
                              )}
                            </div>
                          </li>
                        );
                      }

                      return (
                        <li key={page.ref}>
                          <NavLink
                            to={path}
                            end={path === "/"}
                            onClick={onClose}
                            className="flex items-center gap-2 px-2.5 h-8 w-full no-underline transition-colors duration-100"
                            style={({ isActive }) => ({
                              fontFamily: "var(--font-sans)",
                              fontSize: "0.8125rem",
                              fontWeight: isActive ? 500 : 400,
                              color: isActive ? accentColor : "var(--sidebar-foreground)",
                              background: isActive
                                ? `color-mix(in srgb, ${accentColor} 8%, transparent)`
                                : "transparent",
                              borderRadius: "var(--radius)",
                              borderLeft: isActive ? `2px solid ${accentColor}` : "2px solid transparent",
                              paddingLeft: "10px",
                            })}
                            onMouseEnter={e => {
                              if (!e.currentTarget.classList.contains("active"))
                                e.currentTarget.style.background = "var(--sidebar-accent)";
                            }}
                            onMouseLeave={e => {
                              if (!e.currentTarget.classList.contains("active"))
                                e.currentTarget.style.background = "transparent";
                            }}
                          >
                            {label}
                            {page.kind === "builtin" && page.item.badge && (
                              <span
                                className="ml-auto px-1.5 py-px"
                                style={{
                                  fontFamily: "var(--font-mono)",
                                  fontSize: "0.5625rem",
                                  fontWeight: 500,
                                  textTransform: "uppercase",
                                  letterSpacing: "0.05em",
                                  background: accentColor,
                                  color: "#fff",
                                  borderRadius: "var(--radius)",
                                }}
                              >
                                {page.item.badge}
                              </span>
                            )}
                          </NavLink>
                        </li>
                      );
                    })}

                    {/* Add page button — edit mode only */}
                    {isEditing && (
                      <li>
                        <button
                          onClick={() => {
                            const newId = addNavItem(activeSegment.id, section.title);
                            // Immediately open rename for the new item
                            setRenamingEditId(`nav-label-added-${newId}`);
                            navigate(`/drafts/${newId}`);
                          }}
                          className="flex items-center gap-1.5 h-7 w-full transition-colors duration-100"
                          style={{
                            paddingLeft: "10px",
                            paddingRight: "6px",
                            background: "none",
                            border: "none",
                            cursor: "pointer",
                            borderRadius: "var(--radius)",
                            fontFamily: "var(--font-sans)",
                            fontSize: "0.75rem",
                            color: "var(--muted-foreground)",
                          }}
                          onMouseEnter={e => {
                            (e.currentTarget as HTMLElement).style.color = accentColor;
                            (e.currentTarget as HTMLElement).style.background = `color-mix(in srgb, ${accentColor} 6%, transparent)`;
                          }}
                          onMouseLeave={e => {
                            (e.currentTarget as HTMLElement).style.color = "var(--muted-foreground)";
                            (e.currentTarget as HTMLElement).style.background = "none";
                          }}
                        >
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                            <line x1="12" y1="5" x2="12" y2="19" />
                            <line x1="5" y1="12" x2="19" y2="12" />
                          </svg>
                          Add page
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </div>
            );
          })}

          {isEditing && hasVisiblePages && (
            <button
              type="button"
              onClick={() => {
                const title = addNavGroup(
                  activeSegment.id,
                  "New group",
                  effectiveNav.map(section => section.title),
                );
                setRenamingEditId(navSectionId(activeSegment.id, title));
              }}
              className="flex items-center gap-1.5 h-8 w-full mt-2"
              style={{
                paddingLeft: "10px",
                background: "none",
                border: "none",
                cursor: "pointer",
                borderRadius: "var(--radius)",
                fontFamily: "var(--font-sans)",
                fontSize: "0.75rem",
                color: "var(--muted-foreground)",
              }}
            >
              + Add group
            </button>
          )}
        </nav>

        {/* Footer */}
        <div className="shrink-0 px-3 py-3 border-t" style={{ borderColor: "var(--sidebar-border)" }}>
          <ThemeControl />
          <div className="flex items-center gap-1.5 flex-wrap" style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", color: "var(--muted-foreground)", marginTop: "10px" }}>
            <span>{sidebarVersionText()}</span>
            <BetaPill />
          </div>
          <div style={{ fontFamily: "var(--font-sans)", fontSize: "0.625rem", color: "var(--muted-foreground)", marginTop: "2px" }}>
            {sidebarUpdatedText()}
          </div>
        </div>

        {layout === "drawer" && (
          <div className="px-2 py-2 flex flex-col" style={{ borderTop: "1px solid var(--sidebar-border)" }}>
            {canEdit && (
              <button type="button" onClick={() => setIsEditing(!isEditing)} style={drawerLinkStyle}>
                {isEditing ? "Switch to preview" : "Edit docs"}
              </button>
            )}
            {isAdmin && (
              <Link to="/admin" style={drawerLinkStyle}>
                <Settings size={16} /> Settings
              </Link>
            )}
            {session ? (
              <button type="button" onClick={() => void signOut()} style={drawerLinkStyle}>
                <LogOut size={16} /> Sign out
              </button>
            ) : (
              <Link to={`/login?next=${encodeURIComponent(location.pathname)}`} style={drawerLinkStyle}>
                <LogIn size={16} /> Sign in
              </Link>
            )}
            <a href="https://github.com" target="_blank" rel="noopener noreferrer" style={drawerLinkStyle}>
              <Github size={16} /> GitHub
            </a>
          </div>
        )}
      </aside>
      )}
    </>
  );
}
