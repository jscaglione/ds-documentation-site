import type { DesignSystem } from "../../design-systems/createDesignSystem";
import { dsPath } from "../../design-systems/createDesignSystem";
import type { AddedNavRef, LabelReader } from "./navTrail";
import { hiddenNavKey } from "./navDeletion";
import { addedPagePath } from "./addedPageSlug";
import {
  DRAFT_DESCRIPTION_FALLBACK,
  DRAFT_TITLE_FALLBACK,
  draftEditKeys,
  fieldEditKey,
  navLabelId,
  navSectionId,
  placeholderEditKeys,
} from "./docEdits";

/**
 * Client-side index of documentation pages, sidebar drafts, and imported
 * Figma components. Scoring prefers an exact or prefix title over a
 * description, section, or variant match.
 */

export type SearchKind = "page" | "draft" | "imported";

export interface ImportedSearchInput {
  slug: string;
  displayName: string;
  description: string;
  body: string;
  keywords: string[];
}

export interface SearchRecord {
  id: string;
  kind: SearchKind;
  path: string;
  segmentId: string;
  segmentLabel: string;
  sectionLabel: string;
  accent: string;
  /** Position of the owning design system in the registered list. */
  order: number;
  titles: string[];
  descriptions: string[];
  keywords: string[];
}

export interface SearchHit {
  id: string;
  kind: SearchKind;
  title: string;
  snippet: string;
  path: string;
  segmentId: string;
  segmentLabel: string;
  /** Section name, or "Draft" / "Imported". */
  badge: string;
  sectionLabel: string;
  accent: string;
  score: number;
  order: number;
}

export interface SearchKeyState {
  open: boolean;
  activeIndex: number;
  resultCount: number;
}

export interface SearchKeyEvent {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  /** Target is an input, textarea, select, or contentEditable. */
  typing?: boolean;
  /** Target is one of the component-search inputs. */
  inSearch?: boolean;
}

export type SearchKeyResult =
  | { type: "none" }
  | { type: "focus" }
  | { type: "move"; index: number }
  | { type: "choose"; index: number }
  | { type: "close" };

interface Weights {
  exact: number;
  prefix: number;
  word: number;
  includes: number;
}

const TITLE: Weights = { exact: 1000, prefix: 800, word: 650, includes: 500 };
const SECTION: Weights = { exact: 240, prefix: 200, word: 160, includes: 120 };
const DESCRIPTION: Weights = { exact: 180, prefix: 140, word: 110, includes: 80 };
const VARIANT: Weights = { exact: 160, prefix: 130, word: 100, includes: 70 };
const SEGMENT: Weights = { exact: 100, prefix: 80, word: 60, includes: 40 };

export const SEARCH_RESULT_LIMIT = 20;

const WEB_BUILT: Record<string, { pageId: string; title: string; description: string }> = {
  "/getting-started/installation": {
    pageId: "installation",
    title: "Installation",
    description: "Add the design system to your React project in three steps.",
  },
  "/getting-started/theming": {
    pageId: "theming",
    title: "Theming",
    description: "Override CSS custom properties to apply your brand color, radius, and typography to all components instantly.",
  },
  "/foundations/colors": {
    pageId: "colors",
    title: "Colors",
    description: "A semantic token system built on CSS custom properties. Use tokens instead of raw hex values so themes and dark mode work automatically.",
  },
  "/foundations/typography": {
    pageId: "typography",
    title: "Typography",
    description: "A structured type scale using Plus Jakarta Sans for UI text and JetBrains Mono for code. Every step is defined as a named style, not a raw utility class.",
  },
  "/foundations/spacing": {
    pageId: "spacing",
    title: "Spacing",
    description: "An 8px base unit scale applied consistently throughout layouts, components, and between elements.",
  },
  "/foundations/icons": {
    pageId: "icons",
    title: "Icons",
    description: "The design system uses Lucide React — an open-source icon library with 1400+ icons. Icons are always used at consistent sizes with color inherited from context.",
  },
  "/components/button": {
    pageId: "button",
    title: "Button",
    description: "Triggers an action or event. Supports multiple visual variants, sizes, loading and disabled states.",
  },
};

export function norm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function cleanSpaces(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function uniqueText(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const text = cleanSpaces(value);
    if (!text) continue;
    const key = norm(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

function scoreText(query: string, text: string, weights: Weights): number {
  const q = norm(query);
  const t = norm(text);
  if (!q || !t) return 0;
  if (t === q) return weights.exact;
  if (t.startsWith(q)) return weights.prefix;
  if (t.split(" ").some(word => word.startsWith(q))) return weights.word;
  if (t.includes(q)) return weights.includes;
  return 0;
}

interface Field {
  text: string;
  weights: Weights;
  kind: "title" | "section" | "segment" | "description" | "keyword";
}

function fieldsOf(record: SearchRecord): Field[] {
  return [
    ...record.titles.map(text => ({ text, weights: TITLE, kind: "title" as const })),
    { text: record.sectionLabel, weights: SECTION, kind: "section" as const },
    { text: record.segmentLabel, weights: SEGMENT, kind: "segment" as const },
    ...record.descriptions.map(text => ({ text, weights: DESCRIPTION, kind: "description" as const })),
    ...record.keywords.map(text => ({ text, weights: VARIANT, kind: "keyword" as const })),
  ];
}

function recordScore(query: string, record: SearchRecord): number {
  const q = norm(query);
  if (!q) return 0;
  const fields = fieldsOf(record);
  const fullScores = fields.map(field => scoreText(q, field.text, field.weights));
  const full = fullScores.length ? Math.max(...fullScores) : 0;
  if (full > 0) return full;
  const tokens = q.split(" ").filter(Boolean);
  if (tokens.length < 2) return 0;
  const tokenScores = tokens.map(token => {
    const scores = fields.map(field => scoreText(token, field.text, field.weights));
    return scores.length ? Math.max(...scores) : 0;
  });
  if (tokenScores.some(score => score <= 0)) return 0;
  return Math.min(...tokenScores);
}

function titleScore(query: string, titles: string[]): number {
  const queries = [query, ...norm(query).split(" ").filter(Boolean)];
  let best = 0;
  for (const title of titles) {
    for (const q of queries) best = Math.max(best, scoreText(q, title, TITLE));
  }
  return best;
}

function pickTitle(query: string, titles: string[]): string {
  let bestScore = 0;
  let best = titles[0] ?? "";
  for (const title of titles) {
    const score = scoreText(query, title, TITLE);
    if (score > bestScore) {
      bestScore = score;
      best = title;
    }
  }
  if (bestScore === 0) {
    for (const token of norm(query).split(" ").filter(Boolean)) {
      for (const title of titles) {
        const score = scoreText(token, title, TITLE);
        if (score > bestScore) {
          bestScore = score;
          best = title;
        }
      }
    }
  }
  return best;
}

function clip(value: string, max = 140): string {
  const text = cleanSpaces(value);
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function snippetFor(query: string, record: SearchRecord, matchedTitle: number): string {
  const description = record.descriptions.map(cleanSpaces).find(Boolean) ?? "";
  if (matchedTitle > 0 && description) return clip(description);
  const fields = fieldsOf(record).filter(field => cleanSpaces(field.text));
  const consider = (q: string, current: Field | null, currentScore: number) => {
    let best = current;
    let bestScore = currentScore;
    for (const field of fields) {
      if (field.kind === "title" || field.kind === "segment") continue;
      const score = scoreText(q, field.text, field.weights);
      if (score > bestScore) {
        bestScore = score;
        best = field;
      }
    }
    return { best, bestScore };
  };
  let picked = consider(query, null, 0);
  if (!picked.best) {
    for (const token of norm(query).split(" ").filter(Boolean)) {
      picked = consider(token, picked.best, picked.bestScore);
    }
  }
  const matched = picked.best;
  if (matched?.kind === "keyword") return `Variant: ${cleanSpaces(matched.text)}`;
  if (matched?.kind === "description") return clip(matched.text);
  if (description) return clip(description);
  if (record.kind === "draft" && record.sectionLabel) return record.sectionLabel;
  return "";
}

function definedDescription(segment: DesignSystem, path: string, label: string): string {
  const guides = segment.guides ?? [];
  const candidates = [
    ...guides.map(guide => ({
      path: dsPath(segment.basePath, "getting-started", guide.slug),
      description: guide.description,
      label: guide.label,
    })),
    ...segment.foundations.map(page => ({
      path: dsPath(segment.basePath, "foundations", page.slug),
      description: page.description,
      label: page.label,
    })),
    ...segment.components.map(page => ({
      path: dsPath(segment.basePath, "components", page.slug),
      description: page.description,
      label: page.label,
    })),
  ];
  const found = candidates.find(item => item.path === path);
  if (!found) return `${label} documentation.`;
  return found.description ?? `${found.label} documentation.`;
}

interface PageCopy {
  titleKey: string;
  titleFallback: string;
  descriptionKey: string;
  descriptionFallback: string;
}

function pageCopy(segment: DesignSystem, path: string, label: string): PageCopy {
  if (segment.id === "web" && path === "/") {
    return {
      titleKey: "overview-hero-title",
      titleFallback: "Build with a consistent design language.",
      descriptionKey: "overview-hero-description",
      descriptionFallback:
        "A component library and token system built for product teams — designed for accessibility, theming, and developer ergonomics.",
    };
  }
  if (path === segment.defaultPath) {
    const pageId = `segment-${segment.id}`;
    return {
      titleKey: fieldEditKey(pageId, "title"),
      titleFallback: `${segment.label} Design System`,
      descriptionKey: fieldEditKey(pageId, "description"),
      descriptionFallback: `${segment.description}. Browse foundations, components, and the changelog for this design system.`,
    };
  }
  if (path === dsPath(segment.basePath, "changelog")) {
    const pageId = `changelog-${segment.id}`;
    return {
      titleKey: `${pageId}-title`,
      titleFallback: "Changelog",
      descriptionKey: `${pageId}-description`,
      descriptionFallback: `Release history for ${segment.label}. Breaking changes are flagged explicitly.`,
    };
  }
  const built = segment.id === "web" ? WEB_BUILT[path] : undefined;
  if (built) {
    return {
      titleKey: `${built.pageId}-title`,
      titleFallback: built.title,
      descriptionKey: `${built.pageId}-description`,
      descriptionFallback: built.description,
    };
  }
  const keys = placeholderEditKeys(path);
  return {
    titleKey: keys.title,
    titleFallback: label,
    descriptionKey: keys.description,
    descriptionFallback: definedDescription(segment, path, label),
  };
}

function readText(read: LabelReader, id: string, fallback: string): string {
  const value = read(id, fallback);
  return typeof value === "string" ? value : fallback;
}

function splitSectionKey(sectionKey: string): { segmentId: string; title: string } | null {
  const index = sectionKey.indexOf(":");
  if (index <= 0) return null;
  const segmentId = sectionKey.slice(0, index);
  const title = sectionKey.slice(index + 1);
  if (!segmentId || !title) return null;
  return { segmentId, title };
}

function pushString(out: string[], value: unknown) {
  if (typeof value !== "string") return;
  const trimmed = value.trim();
  if (trimmed) out.push(trimmed);
}

/** Variant names and property values stored on a `doc_components` row. */
export function variantKeywords(variants: unknown, props: unknown): string[] {
  const out: string[] = [];
  if (Array.isArray(variants)) {
    for (const variant of variants) {
      if (typeof variant === "string") {
        pushString(out, variant);
        continue;
      }
      if (!variant || typeof variant !== "object") continue;
      const record = variant as Record<string, unknown>;
      pushString(out, record.name);
      const bag = record.properties ?? record.props;
      if (bag && typeof bag === "object" && !Array.isArray(bag)) {
        for (const [key, value] of Object.entries(bag as Record<string, unknown>)) {
          pushString(out, key);
          pushString(out, value);
        }
      }
    }
  }
  if (Array.isArray(props)) {
    for (const prop of props) {
      if (!prop || typeof prop !== "object") continue;
      const record = prop as Record<string, unknown>;
      pushString(out, record.name);
      pushString(out, record.defaultValue);
      const options = record.options ?? record.variantOptions;
      if (Array.isArray(options)) {
        for (const option of options) pushString(out, option);
      }
    }
  }
  return uniqueText(out);
}

function contentText(content: unknown): { description: string; body: string } {
  if (!content || typeof content !== "object" || Array.isArray(content)) {
    return { description: "", body: "" };
  }
  const record = content as Record<string, unknown>;
  const description = [record.description, record.overview].find(
    value => typeof value === "string" && value.trim(),
  );
  const body = typeof record.body === "string" ? record.body : "";
  return {
    description: typeof description === "string" ? description.trim() : "",
    body: body.trim(),
  };
}

/** One search row from a `doc_components` record. Malformed rows are dropped. */
export function normalizeDocComponentRow(row: unknown): ImportedSearchInput | null {
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  const slug = typeof record.slug === "string" ? record.slug.trim() : "";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  const displayName = typeof record.display_name === "string"
    ? record.display_name.trim()
    : typeof record.displayName === "string"
      ? record.displayName.trim()
      : "";
  if (!displayName) return null;
  const content = contentText(record.content);
  return {
    slug,
    displayName,
    description: content.description,
    body: content.body,
    keywords: variantKeywords(record.variants, record.props),
  };
}

/** `null`, a non-array, and an empty list all become no imported components. */
export function importedFromRows(rows: unknown): ImportedSearchInput[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(row => {
    const normalized = normalizeDocComponentRow(row);
    return normalized ? [normalized] : [];
  });
}

export function buildSearchIndex(input: {
  segments: DesignSystem[];
  read: LabelReader;
  addedNavItems: AddedNavRef[];
  hiddenNavItems?: Iterable<string>;
  components?: ImportedSearchInput[];
}): SearchRecord[] {
  const { segments, read, addedNavItems } = input;
  const hidden = new Set(input.hiddenNavItems ?? []);
  const records: SearchRecord[] = [];
  const orderOf = new Map(segments.map((segment, index) => [segment.id, index]));

  for (const [segmentIndex, segment] of segments.entries()) {
    const segmentLabel = cleanSpaces(readText(read, `segment-label-${segment.id}`, segment.label)) || segment.label;
    for (const section of segment.nav) {
      const sectionLabel = cleanSpaces(readText(read, navSectionId(segment.id, section.title), section.title)) || section.title;
      for (const item of section.items) {
        if (hidden.has(hiddenNavKey(segment.id, item.path))) continue;
        const copy = pageCopy(segment, item.path, item.label);
        const navLabel = readText(read, navLabelId(item.path), item.label);
        const pageTitle = readText(read, copy.titleKey, copy.titleFallback);
        const titles = uniqueText([navLabel, pageTitle, item.label]);
        if (!titles.length) continue;
        const description = readText(read, copy.descriptionKey, copy.descriptionFallback);
        records.push({
          id: `page:${segment.id}:${item.path}`,
          kind: "page",
          path: item.path,
          segmentId: segment.id,
          segmentLabel,
          sectionLabel,
          accent: segment.color,
          order: segmentIndex,
          titles,
          descriptions: uniqueText([description]),
          keywords: [],
        });
      }
    }
  }

  for (const item of addedNavItems) {
    const parsed = splitSectionKey(item.sectionKey);
    const segment = segments.find(entry => entry.id === parsed?.segmentId);
    if (!segment || !item.id) continue;
    const sectionTitle = parsed?.title ?? "";
    const sectionLabel = sectionTitle
      ? cleanSpaces(readText(read, navSectionId(segment.id, sectionTitle), sectionTitle)) || sectionTitle
      : "";
    const keys = draftEditKeys(item.id);
    const title = cleanSpaces(readText(read, keys.title, DRAFT_TITLE_FALLBACK)) || DRAFT_TITLE_FALLBACK;
    const description = readText(read, keys.description, DRAFT_DESCRIPTION_FALLBACK);
    records.push({
      id: `draft:${item.id}`,
      kind: "draft",
      path: addedPagePath(item),
      segmentId: segment.id,
      segmentLabel: cleanSpaces(readText(read, `segment-label-${segment.id}`, segment.label)) || segment.label,
      sectionLabel,
      accent: segment.color,
      order: orderOf.get(segment.id) ?? segments.length,
      titles: uniqueText([title]),
      descriptions: uniqueText([description]),
      keywords: [],
    });
  }

  for (const component of input.components ?? []) {
    if (!component.slug || !component.displayName.trim()) continue;
    records.push({
      id: `imported:${component.slug}`,
      kind: "imported",
      path: `/components/${component.slug}`,
      segmentId: "web",
      segmentLabel: "",
      sectionLabel: "",
      accent: "",
      order: orderOf.get("web") ?? 0,
      titles: uniqueText([component.displayName]),
      descriptions: uniqueText([component.description, component.body]),
      keywords: uniqueText(component.keywords),
    });
  }

  return records;
}

export function searchRecords(records: SearchRecord[], query: string, limit = SEARCH_RESULT_LIMIT): SearchHit[] {
  const q = norm(query);
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const record of records) {
    const score = recordScore(query, record);
    if (score <= 0) continue;
    const matchedTitle = titleScore(query, record.titles);
    const badge = record.kind === "draft" ? "Draft" : record.kind === "imported" ? "Imported" : (record.sectionLabel || "Page");
    hits.push({
      id: record.id,
      kind: record.kind,
      title: pickTitle(query, record.titles),
      snippet: snippetFor(query, record, matchedTitle),
      path: record.path,
      segmentId: record.segmentId,
      segmentLabel: record.segmentLabel,
      badge,
      sectionLabel: record.sectionLabel,
      accent: record.accent,
      score,
      order: record.order,
    });
  }
  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.order !== b.order) return a.order - b.order;
    return a.title.localeCompare(b.title) || a.path.localeCompare(b.path);
  });
  return hits.slice(0, limit);
}

/** A result from another design system should switch the sidebar before navigation. */
export function shouldSwitchSegment(currentId: string, hit: { segmentId: string }): boolean {
  return Boolean(hit.segmentId) && hit.segmentId !== currentId;
}

export function shortcutLabel(platform?: string): string {
  const value = platform ?? (typeof navigator === "undefined"
    ? ""
    : `${navigator.platform || ""} ${navigator.userAgent || ""}`);
  return /Mac|iPhone|iPad|iPod/.test(value) ? "⌘K" : "Ctrl+K";
}

export function typingFromTarget(
  target: EventTarget | {
    isContentEditable?: boolean;
    tagName?: string;
    getAttribute?: (name: string) => string | null;
  } | null,
): { typing: boolean; inSearch: boolean } {
  if (!target || typeof target !== "object") return { typing: false, inSearch: false };
  const el = target as {
    isContentEditable?: boolean;
    tagName?: string;
    getAttribute?: (name: string) => string | null;
  };
  const tag = (el.tagName || "").toLowerCase();
  const typing = el.isContentEditable === true || tag === "input" || tag === "textarea" || tag === "select";
  const inSearch = el.getAttribute?.("data-component-search") === "input";
  return { typing, inSearch };
}

/**
 * Keyboard behavior for both search fields. Arrow keys move the highlighted
 * result, Enter opens it, Escape closes it, and ⌘K / Ctrl+K focuses search
 * unless the user is typing in another field.
 */
export function applySearchKey(event: SearchKeyEvent, state: SearchKeyState): SearchKeyResult {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const shortcut = key === "k" && Boolean(event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
  if (shortcut) {
    if (event.typing && !event.inSearch) return { type: "none" };
    return { type: "focus" };
  }
  if (!event.inSearch) return { type: "none" };
  if (event.isComposing || event.keyCode === 229) return { type: "none" };

  if (event.key === "Escape") return { type: "close" };

  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    if (state.resultCount <= 0) return { type: "none" };
    const delta = event.key === "ArrowDown" ? 1 : -1;
    const current = state.activeIndex;
    const next = current < 0
      ? (delta > 0 ? 0 : state.resultCount - 1)
      : Math.min(state.resultCount - 1, Math.max(0, current + delta));
    return { type: "move", index: next };
  }

  if (event.key === "Enter") {
    if (!state.open || state.resultCount <= 0) return { type: "none" };
    const index = state.activeIndex >= 0 && state.activeIndex < state.resultCount ? state.activeIndex : 0;
    return { type: "choose", index };
  }

  return { type: "none" };
}
