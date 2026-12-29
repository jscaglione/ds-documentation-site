/** @vitest-environment jsdom */
import { act, createElement, createRef, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import "../../design-systems";
import { AuthContext } from "../contexts/AuthContext";
import { EditModeContext } from "../contexts/EditModeContext";
import { SegmentProvider } from "../contexts/SegmentContext";
import { Sidebar } from "./Sidebar";
import { ADDED_NAV_GROUPS_KEY, serializeAddedNavGroups } from "../lib/addedNavGroups";
import { NAV_ORDER_KEY, navOrderFromEdits, serializeNavOrder } from "../lib/navOrder";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function installStorage() {
  const store = new Map<string, string>();
  const memory = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
    clear: () => store.clear(),
    key: (index: number) => [...store.keys()][index] ?? null,
    get length() { return store.size; },
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: memory });
}

beforeAll(installStorage);

const authValue = {
  session: { user: { id: "editor" } },
  profile: { role: "editor" },
  role: "editor",
  loading: false,
  canEdit: true,
  isAdmin: false,
  passwordRecovery: false,
  clearPasswordRecovery: () => {},
  signIn: async () => {},
  signUp: async () => ({ needsConfirmation: false }),
  signOut: async () => {},
};

function Harness({
  addedNavItems = [],
  initialEdits = {},
}: {
  addedNavItems?: { id: string; sectionKey: string }[];
  initialEdits?: Record<string, string>;
}) {
  const [edits, setEdits] = useState(initialEdits);
  const groups = addedNavItems.length
    ? [{ segmentId: "web", title: "Pages" }]
    : [];
  const editValue = {
    isEditing: true,
    setIsEditing: () => {},
    getContent: (id: string, fallback: string) => edits[id] ?? fallback,
    setContent: (id: string, content: string) => setEdits(prev => ({ ...prev, [id]: content })),
    hiddenNavItems: new Set<string>(),
    addedNavItems,
    addedNavGroups: edits[ADDED_NAV_GROUPS_KEY]
      ? JSON.parse(edits[ADDED_NAV_GROUPS_KEY])
      : groups,
    addNavItem: () => "added-1",
    addNavGroup: () => "Pages",
    removeAddedNavItem: () => {},
    hideNavItem: () => {},
    navOrder: navOrderFromEdits(edits),
    setNavOrder: (order: ReturnType<typeof navOrderFromEdits>) => {
      setEdits(prev => ({ ...prev, [NAV_ORDER_KEY]: serializeNavOrder(order) }));
    },
    storybookBlocks: [],
    loading: false,
  };
  return createElement(
    AuthContext.Provider,
    { value: authValue as never },
    createElement(
      EditModeContext.Provider,
      { value: editValue as never },
      createElement(
        MemoryRouter,
        { initialEntries: ["/"] },
        createElement(
          SegmentProvider,
          null,
          createElement(Sidebar, {
            layout: "full",
            isOpen: true,
            expandSection: null,
            onClose: () => {},
            onOpen: () => {},
            returnFocusRef: createRef<HTMLElement>(),
            menuButtonRef: createRef<HTMLButtonElement>(),
          }),
        ),
      ),
    ),
  );
}

function sidebarLabels(host: HTMLElement): string[] {
  return [...host.querySelectorAll("nav li span")]
    .map(node => node.textContent?.trim() ?? "")
    .filter(Boolean);
}

function groupLabels(host: HTMLElement): string[] {
  return [...host.querySelectorAll("nav button")]
    .map(node => node.textContent?.replace(/\s+/g, " ").trim() ?? "")
    .filter(text => text && !text.startsWith("Move ") && text !== "Add page" && !text.startsWith("+"));
}

describe("Edit Mode sidebar reordering", () => {
  let mounted: { host: HTMLDivElement; root: Root } | null = null;

  afterEach(() => {
    if (!mounted) return;
    act(() => { mounted?.root.unmount(); });
    mounted.host.remove();
    mounted = null;
  });

  function mount(node: ReactElement) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => { root.render(node); });
    mounted = { host, root };
    return host;
  }

  it("moves a built-in page down in its group", () => {
    localStorage.setItem("ds-active-segment", "web");
    const host = mount(createElement(Harness));
    const before = sidebarLabels(host);
    const overview = before.indexOf("Overview");
    const installation = before.indexOf("Installation");
    expect(overview).toBeGreaterThanOrEqual(0);
    expect(installation).toBe(overview + 1);

    const moveDown = host.querySelector('button[aria-label="Move Overview down"]') as HTMLButtonElement;
    expect(moveDown).toBeTruthy();
    act(() => { moveDown.click(); });

    const after = sidebarLabels(host);
    expect(after.indexOf("Installation")).toBeLessThan(after.indexOf("Overview"));
  });

  it("moves a draft page above a built-in page", () => {
    localStorage.setItem("ds-active-segment", "web");
    const host = mount(createElement(Harness, {
      addedNavItems: [{ id: "draft-1", sectionKey: "web:Components" }],
      initialEdits: { "nav-label-added-draft-1": "Scratch pad" },
    }));
    const before = sidebarLabels(host);
    expect(before.indexOf("Scratch pad")).toBe(before.indexOf("Tooltip") + 1);

    const moveUp = host.querySelector('button[aria-label="Move Scratch pad up"]') as HTMLButtonElement;
    expect(moveUp).toBeTruthy();
    act(() => { moveUp.click(); });

    const after = sidebarLabels(host);
    expect(after.indexOf("Scratch pad")).toBe(after.indexOf("Tooltip") - 1);
  });

  it("moves a group up in the page tree", () => {
    localStorage.setItem("ds-active-segment", "web");
    const host = mount(createElement(Harness, {
      initialEdits: {
        [ADDED_NAV_GROUPS_KEY]: serializeAddedNavGroups([{ segmentId: "web", title: "Pages" }]),
      },
    }));
    const moveUp = [...host.querySelectorAll("button")].find(
      button => button.getAttribute("aria-label") === "Move Foundations up",
    ) as HTMLButtonElement | undefined;
    expect(moveUp).toBeTruthy();
    act(() => { moveUp!.click(); });
    const labels = groupLabels(host);
    const gettingStarted = labels.findIndex(label => label.includes("Getting Started"));
    const foundations = labels.findIndex(label => label.includes("Foundations"));
    expect(foundations).toBeGreaterThanOrEqual(0);
    expect(foundations).toBeLessThan(gettingStarted);
  });
});
