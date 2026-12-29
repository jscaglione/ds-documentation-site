import { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from "react";
import { useAuth } from "./AuthContext";
import { loadDocState, saveDocState, EMPTY_DOC_STATE, DocState } from "../lib/api";
import { draftEditKeys, editingRequested } from "../lib/docEdits";
import {
  ADDED_NAV_GROUPS_KEY,
  addedNavGroupsFromEdits,
  planAddGroup,
  removeAddedNavGroup,
  serializeAddedNavGroups,
  type AddedNavGroup,
} from "../lib/addedNavGroups";
import {
  NAV_ORDER_KEY,
  navOrderFromEdits,
  serializeNavOrder,
  type NavOrder,
} from "../lib/navOrder";
import {
  assignAddedPageSlug,
  hydrateAddedPageSlugs,
  publishAddedPage,
  renameAddedPageSlug,
  stablePageKey,
} from "../lib/addedPageSlug";
import { migrateDocStatePageKeys } from "../lib/pageContent";
import { DRAFT_TITLE_FALLBACK } from "../lib/docEdits";
import { isSupabaseConfigured } from "../lib/supabase";

export interface AddedNavItem {
  id: string;
  sectionKey: string; // `${segmentId}:${sectionTitle}`
  slug?: string;
  path?: string;
  published?: boolean;
  aliases?: string[];
}

export interface FigmaComponentProp {
  name: string;
  type: "BOOLEAN" | "TEXT" | "INSTANCE_SWAP" | "VARIANT" | string;
  defaultValue: string;
  options?: string[];
}

/** One resolved variant/instance inside a COMPONENT_SET */
export interface FigmaVariantSpec {
  nodeId: string;
  /** Property name → value for this specific variant (e.g. {Size:"Medium", State:"Default"}) */
  props: Record<string, string>;
}

/**
 * Position + style of a TEXT node bound to a TEXT component property.
 * Coordinates are fractions of the root component's bounding box (0–1).
 */
export interface FigmaTextOverlay {
  propName: string;
  x: number; y: number; w: number; h: number;
  fontSize: number;
  textAlign: string;        // "LEFT" | "CENTER" | "RIGHT"
  color: string;            // CSS rgba string
  fontFamily: string;
  fontWeight: number;
  lineHeight?: number;      // px
  letterSpacing?: number;   // em
}

export interface StorybookBlock {
  id: string;
  pageId: string;
  origin: string;
  storyId: string;
  viewMode: "story" | "docs";
  sourceUrl: string;
  height: number;
}

export interface FigmaBlock {
  id: string;
  pageId: string;
  url: string;
  height: number; // px
  // Populated by the figma-proxy Edge Function after import
  fetchState?: "loading" | "done" | "error" | "no-token";
  nodeName?: string;
  nodeType?: string;
  nodeDescription?: string;
  componentProps?: FigmaComponentProp[];
  /** Variant child nodes extracted from COMPONENT_SET children */
  variantSpecs?: FigmaVariantSpec[];
  /** Text nodes bound to TEXT properties — used for live preview overlays */
  textOverlays?: FigmaTextOverlay[];
  /** Root component bounding box in design pixels — used to map overlay fractions to px */
  rootWidth?: number;
  rootHeight?: number;
  fetchError?: string;
}

interface EditModeContextValue {
  isEditing: boolean;
  setIsEditing: (v: boolean) => void;
  getContent: (id: string, defaultContent: string) => string;
  setContent: (id: string, content: string) => void;
  editCount: number;
  saveEdits: () => void;
  discardEdits: () => void;
  hasUnsaved: boolean;
  /** True until the first read from Supabase settles. */
  loading: boolean;
  saving: boolean;
  /** Message from the last failed save/discard, or null. */
  syncError: string | null;
  // TOC
  hiddenTocIds: Set<string>;
  hideTocItem: (id: string) => void;
  restoreAllTocItems: () => void;
  // Sidebar nav
  hiddenNavItems: Set<string>; // "segmentId:path"
  hideNavItem: (segmentId: string, path: string) => void;
  addedNavItems: AddedNavItem[];
  addNavItem: (segmentId: string, sectionTitle: string) => string;
  removeAddedNavItem: (id: string) => void;
  publishAddedNavItem: (id: string) => void;
  addedNavGroups: AddedNavGroup[];
  addNavGroup: (segmentId: string, title?: string, existingTitles?: string[]) => string;
  removeNavGroup: (segmentId: string, title: string) => void;
  navOrder: NavOrder;
  setNavOrder: (order: NavOrder) => void;
  // Figma embeds
  figmaBlocks: FigmaBlock[];
  addFigmaBlock: (pageId: string, url: string) => string;
  removeFigmaBlock: (id: string) => void;
  updateFigmaBlockHeight: (id: string, height: number) => void;
  updateFigmaBlock: (id: string, updates: Partial<FigmaBlock>) => void;
  // Storybook embeds
  storybookBlocks: StorybookBlock[];
  addStorybookBlock: (pageId: string, block: Omit<StorybookBlock, "id" | "pageId" | "height"> & { height?: number }) => string;
  removeStorybookBlock: (id: string) => void;
  updateStorybookBlockHeight: (id: string, height: number) => void;
  /** Latest live snapshot of the CMS payload, including unsaved edits. */
  getDocState: () => DocState;
  /** Replace every CMS slice and persist it. Used by first-run setup. */
  replaceDocState: (state: DocState) => Promise<void>;
}

export const EditModeContext = createContext<EditModeContextValue>({
  isEditing: false,
  setIsEditing: () => {},
  getContent: (_, d) => d,
  setContent: () => {},
  editCount: 0,
  saveEdits: () => {},
  discardEdits: () => {},
  hasUnsaved: false,
  loading: false,
  saving: false,
  syncError: null,
  hiddenTocIds: new Set(),
  hideTocItem: () => {},
  restoreAllTocItems: () => {},
  hiddenNavItems: new Set(),
  hideNavItem: () => {},
  addedNavItems: [],
  addNavItem: () => "",
  removeAddedNavItem: () => {},
  publishAddedNavItem: () => {},
  addedNavGroups: [],
  addNavGroup: () => "",
  removeNavGroup: () => {},
  navOrder: { groups: {}, pages: {} },
  setNavOrder: () => {},
  figmaBlocks: [],
  addFigmaBlock: () => "",
  removeFigmaBlock: () => {},
  updateFigmaBlockHeight: () => {},
  updateFigmaBlock: () => {},
  storybookBlocks: [],
  addStorybookBlock: () => "",
  removeStorybookBlock: () => {},
  updateStorybookBlockHeight: () => {},
  getDocState: () => EMPTY_DOC_STATE,
  replaceDocState: async () => {},
});

export function EditModeProvider({ children }: { children: ReactNode }) {
  const { canEdit } = useAuth();

  const [isEditing, setIsEditingState] = useState(false);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [saving, setSaving] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Every editable slice keeps a live copy and a `saved*` copy. saveEdits()
  // flushes live → Supabase; discardEdits() re-reads Supabase → live.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [savedEdits, setSavedEdits] = useState<Record<string, string>>({});

  const [hiddenTocIds, setHiddenTocIds] = useState<Set<string>>(new Set());
  const [savedHiddenTocIds, setSavedHiddenTocIds] = useState<Set<string>>(new Set());

  const [hiddenNavItems, setHiddenNavItems] = useState<Set<string>>(new Set());
  const [savedHiddenNavItems, setSavedHiddenNavItems] = useState<Set<string>>(new Set());

  const [addedNavItems, setAddedNavItems] = useState<AddedNavItem[]>([]);
  const [savedAddedNavItems, setSavedAddedNavItems] = useState<AddedNavItem[]>([]);

  const [figmaBlocks, setFigmaBlocks] = useState<FigmaBlock[]>([]);
  const [savedFigmaBlocks, setSavedFigmaBlocks] = useState<FigmaBlock[]>([]);

  const [storybookBlocks, setStorybookBlocks] = useState<StorybookBlock[]>([]);
  const [savedStorybookBlocks, setSavedStorybookBlocks] = useState<StorybookBlock[]>([]);
  const snapshotRef = useRef<DocState>(EMPTY_DOC_STATE);

  const applyState = useCallback((s: DocState) => {
    setEdits(s.edits);
    setSavedEdits(s.edits);
    setHiddenTocIds(new Set(s.hiddenToc));
    setSavedHiddenTocIds(new Set(s.hiddenToc));
    setHiddenNavItems(new Set(s.hiddenNav));
    setSavedHiddenNavItems(new Set(s.hiddenNav));
    const addedNav = hydrateAddedPageSlugs(s.addedNav, s.edits);
    setAddedNavItems(addedNav);
    setSavedAddedNavItems(addedNav);
    setFigmaBlocks(s.figmaBlocks);
    setSavedFigmaBlocks(s.figmaBlocks);
    setStorybookBlocks(s.storybookBlocks ?? []);
    setSavedStorybookBlocks(s.storybookBlocks ?? []);
    snapshotRef.current = {
      edits: s.edits,
      hiddenToc: s.hiddenToc,
      hiddenNav: s.hiddenNav,
      addedNav,
      figmaBlocks: s.figmaBlocks,
      storybookBlocks: s.storybookBlocks ?? [],
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    loadDocState()
      .then(state => { if (!cancelled) applyState(state); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [applyState]);

  // Losing edit rights (sign-out, role change) drops you back to preview.
  useEffect(() => {
    if (!canEdit) setIsEditingState(false);
  }, [canEdit]);

  const setIsEditing = useCallback((v: boolean) => {
    setIsEditingState(editingRequested(canEdit, v));
  }, [canEdit]);

  const getContent = useCallback(
    (id: string, defaultContent: string) => edits[id] ?? defaultContent,
    [edits]
  );

  const setContent = useCallback((id: string, content: string) => {
    setEdits(prev => ({ ...prev, [id]: content }));
    if (!id.startsWith("nav-label-added-")) return;
    const pageId = id.slice("nav-label-added-".length);
    setAddedNavItems(prev => prev.map(item =>
      item.id === pageId
        ? renameAddedPageSlug(item, content, { items: prev, ignoreId: pageId })
        : item,
    ));
  }, []);

  const hideTocItem = useCallback((id: string) => {
    setHiddenTocIds(prev => new Set([...prev, id]));
  }, []);

  const restoreAllTocItems = useCallback(() => {
    setHiddenTocIds(new Set());
  }, []);

  const hideNavItem = useCallback((segmentId: string, path: string) => {
    setHiddenNavItems(prev => new Set([...prev, `${segmentId}:${path}`]));
  }, []);

  const addedNavGroups = addedNavGroupsFromEdits(edits);
  const navOrder = navOrderFromEdits(edits);

  const setNavOrder = useCallback((order: NavOrder) => {
    setEdits(prev => ({ ...prev, [NAV_ORDER_KEY]: serializeNavOrder(order) }));
  }, []);

  const addNavGroup = useCallback((segmentId: string, title?: string, existingTitles: string[] = []): string => {
    const plan = planAddGroup({
      segmentId,
      nav: existingTitles.map(sectionTitle => ({ title: sectionTitle, items: [] })),
      groups: addedNavGroups,
      title,
    });
    setEdits(prev => {
      const next = planAddGroup({
        segmentId,
        nav: existingTitles.map(sectionTitle => ({ title: sectionTitle, items: [] })),
        groups: addedNavGroupsFromEdits(prev),
        title,
      });
      return { ...prev, [ADDED_NAV_GROUPS_KEY]: serializeAddedNavGroups(next.groups) };
    });
    return plan.sectionTitle;
  }, [addedNavGroups]);

  const addNavItem = useCallback((segmentId: string, sectionTitle: string): string => {
    const id = `added-${Date.now()}`;
    setAddedNavItems(prev => {
      const created = assignAddedPageSlug(
        { id, sectionKey: `${segmentId}:${sectionTitle}`, published: false },
        DRAFT_TITLE_FALLBACK,
        { items: prev },
      );
      return [...prev, created];
    });
    return id;
  }, []);

  const publishAddedNavItem = useCallback((id: string) => {
    setAddedNavItems(prev => prev.map(item => item.id === id ? publishAddedPage(item) : item));
  }, []);

  const removeNavGroup = useCallback((segmentId: string, title: string) => {
    setEdits(prev => ({
      ...prev,
      [ADDED_NAV_GROUPS_KEY]: serializeAddedNavGroups(
        removeAddedNavGroup(addedNavGroupsFromEdits(prev), segmentId, title),
      ),
    }));
  }, []);

  const removeAddedNavItem = useCallback((id: string) => {
    setAddedNavItems(prev => {
      const removed = prev.find(item => item.id === id);
      const nextItems = prev.filter(item => item.id !== id);
      if (removed && !nextItems.some(item => item.sectionKey === removed.sectionKey)) {
        const split = removed.sectionKey.indexOf(":");
        const segmentId = split > 0 ? removed.sectionKey.slice(0, split) : "";
        const title = split > 0 ? removed.sectionKey.slice(split + 1) : "";
        if (segmentId && title) {
          setEdits(edits => ({
            ...edits,
            [ADDED_NAV_GROUPS_KEY]: serializeAddedNavGroups(
              removeAddedNavGroup(addedNavGroupsFromEdits(edits), segmentId, title),
            ),
          }));
        }
      }
      return nextItems;
    });
    setEdits(prev => {
      const next = { ...prev };
      const keys = draftEditKeys(id);
      delete next[keys.title];
      delete next[keys.description];
      delete next[keys.sectionTitle];
      delete next[keys.body];
      return next;
    });
  }, []);

  const addFigmaBlock = useCallback((pageId: string, url: string): string => {
    const id = `figma-${Date.now()}`;
    setFigmaBlocks(prev => [...prev, { id, pageId: stablePageKey(pageId, addedNavItems), url, height: 560 }]);
    return id;
  }, [addedNavItems]);

  const removeFigmaBlock = useCallback((id: string) => {
    setFigmaBlocks(prev => prev.filter(b => b.id !== id));
    setEdits(prev => {
      const next = { ...prev };
      delete next[`figma-caption-${id}`];
      return next;
    });
  }, []);

  const updateFigmaBlockHeight = useCallback((id: string, height: number) => {
    setFigmaBlocks(prev => prev.map(b => b.id === id ? { ...b, height } : b));
  }, []);

  const updateFigmaBlock = useCallback((id: string, updates: Partial<FigmaBlock>) => {
    setFigmaBlocks(prev => prev.map(b => b.id === id ? { ...b, ...updates } : b));
  }, []);

  const addStorybookBlock = useCallback((
    pageId: string,
    block: Omit<StorybookBlock, "id" | "pageId" | "height"> & { height?: number },
  ): string => {
    const id = `storybook-${Date.now()}`;
    setStorybookBlocks(prev => [...prev, {
      id,
      pageId: stablePageKey(pageId, addedNavItems),
      origin: block.origin,
      storyId: block.storyId,
      viewMode: block.viewMode,
      sourceUrl: block.sourceUrl,
      height: block.height ?? 420,
    }]);
    return id;
  }, [addedNavItems]);

  const removeStorybookBlock = useCallback((id: string) => {
    setStorybookBlocks(prev => prev.filter(b => b.id !== id));
    setEdits(prev => {
      const next = { ...prev };
      delete next[`storybook-caption-${id}`];
      return next;
    });
  }, []);

  const updateStorybookBlockHeight = useCallback((id: string, height: number) => {
    setStorybookBlocks(prev => prev.map(b => b.id === id ? { ...b, height } : b));
  }, []);

  const saveEdits = useCallback(() => {
    const snapshot = migrateDocStatePageKeys({
      edits,
      hiddenToc: [...hiddenTocIds],
      hiddenNav: [...hiddenNavItems],
      addedNav: addedNavItems,
      figmaBlocks,
      storybookBlocks,
    });
    setSaving(true);
    setSyncError(null);
    saveDocState(snapshot)
      .then(() => {
        setEdits({ ...snapshot.edits });
        setHiddenTocIds(new Set(snapshot.hiddenToc));
        setHiddenNavItems(new Set(snapshot.hiddenNav));
        setAddedNavItems([...snapshot.addedNav]);
        setFigmaBlocks([...snapshot.figmaBlocks]);
        setStorybookBlocks([...snapshot.storybookBlocks]);
        setSavedEdits({ ...snapshot.edits });
        setSavedHiddenTocIds(new Set(snapshot.hiddenToc));
        setSavedHiddenNavItems(new Set(snapshot.hiddenNav));
        setSavedAddedNavItems([...snapshot.addedNav]);
        setSavedFigmaBlocks([...snapshot.figmaBlocks]);
        setSavedStorybookBlocks([...snapshot.storybookBlocks]);
      })
      .catch(e => setSyncError(e instanceof Error ? e.message : "Save failed"))
      .finally(() => setSaving(false));
  }, [edits, hiddenTocIds, hiddenNavItems, addedNavItems, figmaBlocks, storybookBlocks]);

  snapshotRef.current = {
    edits,
    hiddenToc: [...hiddenTocIds],
    hiddenNav: [...hiddenNavItems],
    addedNav: addedNavItems,
    figmaBlocks,
    storybookBlocks,
  };

  const getDocState = useCallback(() => snapshotRef.current, []);

  const replaceDocState = useCallback(async (state: DocState) => {
    const snapshot = migrateDocStatePageKeys(state);
    applyState(snapshot);
    if (!isSupabaseConfigured) return;
    setSaving(true);
    setSyncError(null);
    try {
      await saveDocState(snapshot);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Save failed";
      setSyncError(message);
      throw e instanceof Error ? e : new Error(message);
    } finally {
      setSaving(false);
    }
  }, [applyState]);

  const discardEdits = useCallback(() => {
    if (!isSupabaseConfigured) {
      applyState(EMPTY_DOC_STATE);
      return;
    }
    setSaving(true);
    setSyncError(null);
    loadDocState()
      .then(applyState)
      .catch(e => setSyncError(e instanceof Error ? e.message : "Reload failed"))
      .finally(() => setSaving(false));
  }, [applyState]);

  const textUnsaved =
    Object.keys(edits).some(k => edits[k] !== savedEdits[k]) ||
    Object.keys(savedEdits).some(k => savedEdits[k] !== edits[k]);

  const tocUnsaved =
    hiddenTocIds.size !== savedHiddenTocIds.size ||
    [...hiddenTocIds].some(id => !savedHiddenTocIds.has(id));

  const navHiddenUnsaved =
    hiddenNavItems.size !== savedHiddenNavItems.size ||
    [...hiddenNavItems].some(id => !savedHiddenNavItems.has(id));

  const navAddedUnsaved = JSON.stringify(addedNavItems) !== JSON.stringify(savedAddedNavItems);

  const figmaUnsaved = figmaBlocks.length !== savedFigmaBlocks.length ||
    figmaBlocks.some((b, i) => (
      b.height !== savedFigmaBlocks[i]?.height ||
      b.pageId !== savedFigmaBlocks[i]?.pageId
    ));

  const storybookUnsaved = JSON.stringify(storybookBlocks) !== JSON.stringify(savedStorybookBlocks);

  const hasUnsaved = textUnsaved || tocUnsaved || navHiddenUnsaved || navAddedUnsaved || figmaUnsaved || storybookUnsaved;

  const editCount =
    Object.keys(edits).length +
    hiddenTocIds.size +
    hiddenNavItems.size +
    addedNavItems.length +
    figmaBlocks.length +
    storybookBlocks.length;

  return (
    <EditModeContext.Provider
      value={{
        isEditing, setIsEditing,
        getContent, setContent,
        editCount,
        saveEdits, discardEdits, hasUnsaved,
        loading, saving, syncError,
        hiddenTocIds, hideTocItem, restoreAllTocItems,
        hiddenNavItems, hideNavItem,
        addedNavItems, addNavItem, removeAddedNavItem, publishAddedNavItem,
        addedNavGroups, addNavGroup, removeNavGroup,
        navOrder, setNavOrder,
        figmaBlocks, addFigmaBlock, removeFigmaBlock, updateFigmaBlockHeight, updateFigmaBlock,
        storybookBlocks, addStorybookBlock, removeStorybookBlock, updateStorybookBlockHeight,
        getDocState, replaceDocState,
      }}
    >
      {children}
    </EditModeContext.Provider>
  );
}

export function useEditMode() {
  return useContext(EditModeContext);
}
