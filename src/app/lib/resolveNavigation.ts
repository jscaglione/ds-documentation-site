import { createElement, type ComponentType, type ReactNode } from "react";
import { createDesignSystem, dsPath, type DesignSystem } from "../../design-systems/createDesignSystem";
import { web } from "../../design-systems/web";
import { mobile } from "../../design-systems/mobile";
import { marketing } from "../../design-systems/marketing";
import { data } from "../../design-systems/data";
import { internal } from "../../design-systems/internal";
import type { NavSection } from "../components/nav-data";
import { ChangelogPage } from "../pages/ChangelogPage";
import { PlaceholderPage } from "../pages/PlaceholderPage";
import { SegmentLandingPage } from "../pages/SegmentLandingPage";
import {
  defaultMainNavigation,
  resolvedSectionDescription,
  type MainNavigationConfig,
  type MainNavigationSection,
} from "./mainNavigation";
import { navTemplateById } from "./navTemplates";

export const BUILTIN_SYSTEMS: DesignSystem[] = [web, mobile, marketing, data, internal];

const BUILTIN_BY_ID = new Map(BUILTIN_SYSTEMS.map(system => [system.id, system]));

export function builtinBasePath(id: string): string {
  return BUILTIN_BY_ID.get(id)?.basePath ?? "";
}

export function slugToBasePath(slug: string): string {
  return slug ? `/${slug}` : "";
}

export function remapNavPath(path: string, fromBase: string, toBase: string): string {
  if (fromBase === toBase) return path;
  if (!fromBase) {
    if (path === "/") return toBase || "/";
    return `${toBase}${path}`;
  }
  if (path === fromBase) return toBase || "/";
  if (path.startsWith(`${fromBase}/`)) {
    const rest = path.slice(fromBase.length);
    return toBase ? `${toBase}${rest}` : rest || "/";
  }
  return path;
}

function remapNav(nav: NavSection[], fromBase: string, toBase: string): NavSection[] {
  return nav.map(section => ({
    ...section,
    items: section.items.map(item => ({
      ...item,
      path: remapNavPath(item.path, fromBase, toBase),
    })),
  }));
}

function remapBuiltinSystem(section: MainNavigationSection): DesignSystem {
  const original = BUILTIN_BY_ID.get(section.id) ?? web;
  const toBase = slugToBasePath(section.slug);
  const fromBase = original.basePath;
  const nav = remapNav(original.nav, fromBase, toBase);
  const defaultPath = remapNavPath(original.defaultPath, fromBase, toBase);
  const routes = original.routes.map(route => {
    if (route.index) {
      if (!toBase) return route;
      return { path: toBase.replace(/^\//, ""), Component: original.overview.Page };
    }
    if (!route.path) return route;
    const absolute = `/${route.path}`;
    const remapped = remapNavPath(absolute, fromBase, toBase);
    return { ...route, path: remapped.replace(/^\//, "") };
  });
  return {
    ...original,
    label: section.label,
    description: resolvedSectionDescription(section),
    basePath: toBase,
    defaultPath,
    nav,
    routes,
  };
}

export function seedCustomSystem(section: MainNavigationSection): DesignSystem {
  const template = navTemplateById(section.templateId);
  const basePath = slugToBasePath(section.slug);
  if (template.emptySidebar) {
    const overviewPath = basePath || "/";
    return {
      id: section.id,
      label: section.label,
      description: resolvedSectionDescription(section),
      color: template.color,
      basePath,
      overview: { Page: template.overview.Page ?? SegmentLandingPage },
      guides: [],
      foundations: [],
      components: [],
      changelog: [],
      defaultPath: overviewPath,
      nav: [],
      routes: [
        overviewPath === "/"
          ? { index: true, Component: template.overview.Page ?? SegmentLandingPage }
          : { path: overviewPath.replace(/^\//, ""), Component: template.overview.Page ?? SegmentLandingPage },
      ],
    };
  }

  const built = createDesignSystem({
    id: section.id,
    label: section.label,
    description: resolvedSectionDescription(section),
    color: template.color,
    basePath,
    overview: template.overview,
    guides: template.guides,
    foundations: template.foundations,
    components: template.components,
    changelog: template.changelog,
  });

  if (!template.includeChangelog) {
    const changelogPath = dsPath(basePath, "changelog");
    return {
      ...built,
      nav: built.nav.filter(entry => entry.title !== "Resources"),
      routes: built.routes.filter(route => route.path !== changelogPath.replace(/^\//, "")),
    };
  }

  return built;
}

export function resolveDesignSystem(section: MainNavigationSection): DesignSystem {
  if (section.builtin && BUILTIN_BY_ID.has(section.id)) return remapBuiltinSystem(section);
  return seedCustomSystem(section);
}

export interface ResolvedNavigation {
  config: MainNavigationConfig;
  all: DesignSystem[];
  visible: DesignSystem[];
}

export function resolveNavigation(config: MainNavigationConfig = defaultMainNavigation()): ResolvedNavigation {
  const all = config.sections.map(resolveDesignSystem);
  const visibleIds = new Set(config.sections.filter(section => section.visible).map(section => section.id));
  return {
    config,
    all,
    visible: all.filter(system => visibleIds.has(system.id)),
  };
}

export function originalPathForSystem(system: DesignSystem, pathname: string): string {
  if (!sectionIsRemapped(system)) return pathname;
  const original = BUILTIN_BY_ID.get(system.id);
  if (!original) return pathname;
  return remapNavPath(pathname, system.basePath, original.basePath);
}

export function sectionIsRemapped(system: DesignSystem): boolean {
  const original = BUILTIN_BY_ID.get(system.id);
  if (!original) return true;
  return original.basePath !== system.basePath;
}

export function findSystemRoute(system: DesignSystem, pathname: string): {
  Component?: ComponentType;
  element?: ReactNode;
} | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === system.defaultPath) {
    return { Component: system.overview.Page };
  }
  const original = BUILTIN_BY_ID.get(system.id);
  const lookupPath = original ? originalPathForSystem(system, path) : path;
  const source = original ?? system;
  for (const route of source.routes) {
    if (route.index && (lookupPath === "/" || lookupPath === source.defaultPath)) {
      return { Component: route.Component, element: route.element };
    }
    if (!route.path) continue;
    const absolute = `/${route.path}`;
    if (absolute === lookupPath) {
      return { Component: route.Component, element: route.element };
    }
  }
  const item = system.nav.flatMap(entry => entry.items).find(entry => entry.path === path);
  if (!item) return null;
  if (path === dsPath(system.basePath, "changelog") || path.endsWith("/changelog")) {
    return {
      element: createElement(ChangelogPage, {
        pageId: `changelog-${system.id}`,
        entries: system.changelog,
        systemLabel: system.label,
      }),
    };
  }
  return {
    element: createElement(PlaceholderPage, {
      title: item.label,
      description: `${item.label} documentation.`,
    }),
  };
}

export function matchResolvedSystem(pathname: string, systems: DesignSystem[]): DesignSystem | undefined {
  const prefixed = systems
    .filter(system => system.basePath)
    .sort((a, b) => b.basePath.length - a.basePath.length);
  const hit = prefixed.find(system =>
    pathname === system.basePath || pathname.startsWith(`${system.basePath}/`),
  );
  if (hit) return hit;
  const first = pathname.split("/").filter(Boolean)[0];
  const root = systems.find(system => !system.basePath);
  if (!first) return root;
  if (root && isRootWebSegment(first)) return root;
  return undefined;
}

function isRootWebSegment(segment: string): boolean {
  return segment === "getting-started" || segment === "foundations" || segment === "changelog" || segment === "components";
}

export function firstVisiblePath(resolved: ResolvedNavigation): string {
  return resolved.visible[0]?.defaultPath || "/";
}

export function redirectForMainNavigation(
  pathname: string,
  resolved: ResolvedNavigation,
): string | null {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (
    path === "/admin" || path.startsWith("/admin/") ||
    path === "/login" || path === "/forgot-password" || path === "/reset-password" ||
    path === "/drafts" || path.startsWith("/drafts/") ||
    path === "/components" || path.startsWith("/components/")
  ) {
    return null;
  }

  for (const section of resolved.config.sections) {
    const original = BUILTIN_BY_ID.get(section.id);
    if (!original || original.basePath === slugToBasePath(section.slug)) continue;
    const fromBase = original.basePath;
    const onOriginal = fromBase
      ? path === fromBase || path.startsWith(`${fromBase}/`)
      : isRootWebPath(path);
    if (!onOriginal) continue;
    const next = remapNavPath(path, fromBase, slugToBasePath(section.slug));
    if (next !== path) return next;
  }

  const owner = matchResolvedSystem(path, resolved.all);
  if (!owner) return null;
  const section = resolved.config.sections.find(entry => entry.id === owner.id);
  if (section && !section.visible) return firstVisiblePath(resolved);

  if (path === "/" && !resolved.all.some(system => !system.basePath)) {
    return firstVisiblePath(resolved);
  }
  return null;
}

function isRootWebPath(path: string): boolean {
  return (
    path === "/" ||
    path.startsWith("/getting-started/") ||
    path.startsWith("/foundations/") ||
    path.startsWith("/changelog") ||
    (path.startsWith("/components/") && path !== "/components/drafts")
  );
}

export function templateSeedSummary(templateId: string, slug: string) {
  const system = seedCustomSystem({
    id: `preview-${templateId}`,
    label: templateId,
    slug,
    visible: true,
    builtin: false,
    templateId: navTemplateById(templateId).id,
  });
  return {
    nav: system.nav,
    childCount: system.nav.reduce((sum, section) => sum + section.items.length, 0),
    paths: system.nav.flatMap(section => section.items.map(item => item.path)),
    defaultPath: system.defaultPath,
  };
}
