import { Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router";
import { useEditMode } from "../contexts/EditModeContext";
import { useSegment } from "../contexts/SegmentContext";
import { listDocComponentsForSearch } from "../lib/api";
import {
  applySearchKey,
  buildSearchIndex,
  importedFromRows,
  searchRecords,
  shortcutLabel,
  shouldSwitchSegment,
  typingFromTarget,
  type ImportedSearchInput,
  type SearchHit,
} from "../lib/componentSearch";
import { readImportedProse, subscribeDocComponentLabels } from "../lib/docComponentLabels";
import { useMainNavigation } from "../contexts/MainNavigationContext";

let importedRows: ImportedSearchInput[] = [];
let importedState: "idle" | "loading" | "ready" = "idle";
const importedListeners = new Set<() => void>();

function subscribeImported(listener: () => void): () => void {
  importedListeners.add(listener);
  if (importedState === "idle") {
    importedState = "loading";
    listDocComponentsForSearch()
      .then(rows => {
        importedRows = importedFromRows(rows);
      })
      .catch(() => {
        importedRows = [];
      })
      .finally(() => {
        importedState = "ready";
        importedListeners.forEach(fn => fn());
      });
  }
  return () => {
    importedListeners.delete(listener);
  };
}

function withSessionProse(components: ImportedSearchInput[]): ImportedSearchInput[] {
  return components.map(component => {
    const session = readImportedProse(component.slug);
    if (!session) return component;
    const displayName = session.displayName.trim();
    return {
      ...component,
      displayName: displayName || component.displayName,
      description: session.description,
      body: session.body,
    };
  });
}

export function SearchResultsPanel({
  query,
  hits,
  activeIndex,
  listId,
  placement,
  onHover,
  onChoose,
}: {
  query: string;
  hits: SearchHit[];
  activeIndex: number;
  listId: string;
  placement: "overlay" | "inline";
  onHover: (index: number) => void;
  onChoose: (hit: SearchHit) => void;
}) {
  const activeId = activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined;
  useEffect(() => {
    if (!activeId || typeof document === "undefined") return;
    document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);

  const position = placement === "overlay"
    ? { position: "absolute" as const, top: "calc(100% + 6px)", left: 0, right: 0, zIndex: 70 }
    : { position: "relative" as const, marginTop: 6 };

  return (
    <div
      id={listId}
      role={hits.length ? "listbox" : "status"}
      aria-label={hits.length ? "Search results" : undefined}
      style={{
        ...position,
        background: "var(--card)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        boxShadow: "0 12px 32px rgba(14, 15, 22, 0.12)",
        maxHeight: placement === "overlay" ? 360 : 280,
        overflowY: "auto",
        overscrollBehavior: "contain",
        padding: 4,
      }}
    >
      {hits.length === 0 ? (
        <div style={{ padding: "12px 10px" }}>
          <p
            style={{
              margin: 0,
              fontFamily: "var(--font-sans)",
              fontSize: "0.8125rem",
              fontWeight: 600,
              color: "var(--foreground)",
            }}
          >
            No matches for “{query.trim()}”
          </p>
          <p
            style={{
              margin: "4px 0 0",
              fontFamily: "var(--font-sans)",
              fontSize: "0.75rem",
              lineHeight: 1.5,
              color: "var(--muted-foreground)",
            }}
          >
            Try a page name, a component, or part of a description.
          </p>
        </div>
      ) : (
        <>
          {hits.map((hit, index) => {
            const active = index === activeIndex;
            return (
              <div
                key={hit.id}
                id={`${listId}-option-${index}`}
                role="option"
                aria-selected={active}
                onMouseEnter={() => onHover(index)}
                onMouseDown={event => event.preventDefault()}
                onClick={() => onChoose(hit)}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 4,
                  width: "100%",
                  textAlign: "left",
                  padding: "8px 10px",
                  border: "none",
                  borderLeft: `2px solid ${active ? (hit.accent || "var(--primary)") : "transparent"}`,
                  borderRadius: "var(--radius)",
                  background: active ? "var(--muted)" : "transparent",
                  cursor: "pointer",
                }}
              >
                <span
                  style={{
                    fontFamily: "var(--font-sans)",
                    fontSize: "0.8125rem",
                    fontWeight: 600,
                    color: "var(--foreground)",
                    lineHeight: 1.3,
                  }}
                >
                  {hit.title}
                </span>
                {hit.snippet && (
                  <span
                    style={{
                      fontFamily: "var(--font-sans)",
                      fontSize: "0.75rem",
                      lineHeight: 1.45,
                      color: "var(--muted-foreground)",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {hit.snippet}
                  </span>
                )}
                <span className="flex items-center gap-1.5" style={{ marginTop: 2 }}>
                  {hit.segmentLabel && (
                    <SearchBadge color={hit.accent}>{hit.segmentLabel}</SearchBadge>
                  )}
                  <SearchBadge color={hit.kind === "page" ? undefined : hit.accent}>{hit.badge}</SearchBadge>
                </span>
              </div>
            );
          })}
          <div
            style={{
              padding: "6px 10px 4px",
              fontFamily: "var(--font-sans)",
              fontSize: "0.6875rem",
              color: "var(--muted-foreground)",
            }}
          >
            ↑↓ to move · Enter to open · Esc to close
          </div>
        </>
      )}
    </div>
  );
}

function SearchBadge({ children, color }: { children: string; color?: string }) {
  return (
    <span
      style={{
        fontFamily: "var(--font-sans)",
        fontSize: "0.625rem",
        fontWeight: 600,
        letterSpacing: "0.04em",
        textTransform: "uppercase",
        color: color || "var(--muted-foreground)",
        background: color ? `color-mix(in srgb, ${color} 12%, transparent)` : "var(--secondary)",
        borderRadius: "var(--radius)",
        padding: "1px 6px",
      }}
    >
      {children}
    </span>
  );
}

export function SearchField({
  variant,
  drawerOpen = true,
  onOpenDrawer,
  onNavigate,
}: {
  variant: "topbar" | "sidebar";
  /** Phone drawer: the input can take focus only after the drawer is open. */
  drawerOpen?: boolean;
  onOpenDrawer?: () => void;
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const { activeSegment, setActiveSegment } = useSegment();
  const { visibleSystems } = useMainNavigation();
  const { getContent, addedNavItems, hiddenNavItems } = useEditMode();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wantFocus = useRef(false);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [focusNonce, setFocusNonce] = useState(0);
  const [imported, setImported] = useState<ImportedSearchInput[]>(importedRows);
  const [proseTick, setProseTick] = useState(0);
  const shortcut = shortcutLabel();

  useEffect(() => subscribeImported(() => setImported(importedRows.slice())), []);
  useEffect(() => subscribeDocComponentLabels(() => setProseTick(tick => tick + 1)), []);

  const index = useMemo(() => {
    void proseTick;
    return buildSearchIndex({
      segments: visibleSystems,
      read: getContent,
      addedNavItems,
      hiddenNavItems,
      components: withSessionProse(imported),
    });
  }, [getContent, addedNavItems, hiddenNavItems, imported, proseTick, visibleSystems]);

  const hits = useMemo(() => searchRecords(index, query), [index, query]);
  const show = focused && !dismissed && query.trim().length > 0;
  const visibleIndex = hits.length === 0 ? -1 : Math.min(Math.max(activeIndex, 0), hits.length - 1);

  useEffect(() => {
    if (!wantFocus.current || !drawerOpen) return;
    wantFocus.current = false;
    // The phone drawer moves focus to its first control when it opens.
    // Focus search after that so ⌘K / Ctrl+K lands in the field.
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    return () => window.clearTimeout(id);
  }, [drawerOpen, focusNonce]);

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      const target = typingFromTarget(event.target);
      const action = applySearchKey(
        {
          key: event.key,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          shiftKey: event.shiftKey,
          isComposing: event.isComposing,
          typing: target.typing,
          inSearch: target.inSearch,
        },
        { open: false, activeIndex: -1, resultCount: 0 },
      );
      if (action.type !== "focus") return;
      const desktop = typeof window.matchMedia === "function" && window.matchMedia("(min-width: 768px)").matches;
      if (variant === "topbar" && !desktop) return;
      if (variant === "sidebar" && desktop) return;
      event.preventDefault();
      if (variant === "sidebar") {
        wantFocus.current = true;
        onOpenDrawer?.();
        setFocusNonce(nonce => nonce + 1);
        return;
      }
      inputRef.current?.focus();
      inputRef.current?.select();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [variant, onOpenDrawer]);

  useEffect(() => {
    if (!show) return;
    function onPointer(event: MouseEvent) {
      const node = event.target;
      if (node instanceof Node && rootRef.current?.contains(node)) return;
      setDismissed(true);
      setFocused(false);
      inputRef.current?.blur();
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [show]);

  function choose(hit: SearchHit) {
    const currentId = activeSegment?.id ?? "";
    if (shouldSwitchSegment(currentId, hit)) {
      const segment = visibleSystems.find(entry => entry.id === hit.segmentId);
      if (segment) {
        try {
          localStorage.setItem("ds-active-segment", segment.id);
        } catch {
          /* private mode */
        }
        setActiveSegment(segment);
      }
    }
    navigate(hit.path);
    setQuery("");
    setDismissed(true);
    setFocused(false);
    inputRef.current?.blur();
    onNavigate?.();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const action = applySearchKey(
      {
        key: event.key,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        isComposing: event.nativeEvent.isComposing,
        keyCode: event.keyCode,
        typing: true,
        inSearch: true,
      },
      { open: show, activeIndex: visibleIndex, resultCount: hits.length },
    );
    if (action.type === "move") {
      event.preventDefault();
      setActiveIndex(action.index);
      setDismissed(false);
    } else if (action.type === "choose") {
      event.preventDefault();
      const hit = hits[action.index];
      if (hit) choose(hit);
    } else if (action.type === "close") {
      event.preventDefault();
      // Close the result list first. A second Escape can still dismiss the phone drawer.
      if (show) event.stopPropagation();
      setQuery("");
      setActiveIndex(0);
      setDismissed(true);
      setFocused(false);
      event.currentTarget.blur();
    } else if (action.type === "focus") {
      event.preventDefault();
      event.currentTarget.select();
    }
  }

  const compact = variant === "sidebar";

  return (
    <div ref={rootRef} style={{ position: "relative", width: "100%" }}>
      <div
        className={compact ? "flex items-center gap-2 px-2.5 min-h-11" : "flex items-center gap-2 px-3 h-8 transition-all duration-150"}
        style={{
          background: "var(--input-background)",
          border: `1px solid ${focused ? "var(--primary)" : "var(--border)"}`,
          borderRadius: "var(--radius)",
          boxShadow: focused ? "0 0 0 3px color-mix(in srgb, var(--primary) 15%, transparent)" : "none",
        }}
      >
        {compact ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ color: "var(--muted-foreground)", flexShrink: 0 }} aria-hidden>
            <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
          </svg>
        ) : (
          <Search size={13} style={{ color: "var(--muted-foreground)", flexShrink: 0 }} aria-hidden />
        )}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={show}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={show && visibleIndex >= 0 ? `${listId}-option-${visibleIndex}` : undefined}
          aria-label={compact ? "Search" : "Search components, tokens, and pages"}
          data-component-search="input"
          placeholder={compact ? "Search…" : "Search components, tokens…"}
          value={query}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          onChange={event => {
            setQuery(event.target.value);
            setActiveIndex(0);
            setDismissed(false);
          }}
          onFocus={() => {
            setFocused(true);
            setDismissed(false);
          }}
          onBlur={() => {
            window.setTimeout(() => {
              const active = document.activeElement;
              if (active instanceof Node && rootRef.current?.contains(active)) return;
              setFocused(false);
            }, 0);
          }}
          onKeyDown={onKeyDown}
          className="flex-1 bg-transparent outline-none border-none"
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.8125rem",
            color: "var(--foreground)",
            minWidth: 0,
          }}
        />
        {!compact && !query && (
          <kbd
            className="hidden lg:flex items-center gap-0.5 shrink-0"
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "0.625rem",
              color: "var(--muted-foreground)",
              background: "var(--card)",
              border: "1px solid var(--border)",
              borderRadius: "2px",
              padding: "1px 4px",
            }}
          >
            {shortcut}
          </kbd>
        )}
      </div>
      <span
        role="status"
        style={{
          position: "absolute",
          width: 1,
          height: 1,
          overflow: "hidden",
          clip: "rect(0 0 0 0)",
        }}
      >
        {show ? (hits.length ? `${hits.length} results` : `No results for ${query.trim()}`) : ""}
      </span>
      {show && (
        <SearchResultsPanel
          query={query}
          hits={hits}
          activeIndex={visibleIndex}
          listId={listId}
          placement={compact ? "inline" : "overlay"}
          onHover={setActiveIndex}
          onChoose={choose}
        />
      )}
    </div>
  );
}
