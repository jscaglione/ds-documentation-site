import type { DesignSystem } from "./createDesignSystem";

export const DESIGN_SYSTEMS: DesignSystem[] = [];
export const ALL_DESIGN_SYSTEMS: DesignSystem[] = [];

let catalogRevision = 0;
const catalogListeners = new Set<() => void>();

export function setDesignSystems(systems: DesignSystem[], allSystems: DesignSystem[] = systems) {
  DESIGN_SYSTEMS.length = 0;
  DESIGN_SYSTEMS.push(...systems);
  ALL_DESIGN_SYSTEMS.length = 0;
  ALL_DESIGN_SYSTEMS.push(...allSystems);
  catalogRevision += 1;
  for (const listener of catalogListeners) listener();
}

export function subscribeDesignSystems(listener: () => void): () => void {
  catalogListeners.add(listener);
  return () => {
    catalogListeners.delete(listener);
  };
}

export function getDesignSystemsRevision(): number {
  return catalogRevision;
}

export function matchDesignSystem(pathname: string): DesignSystem {
  const pool = ALL_DESIGN_SYSTEMS.length ? ALL_DESIGN_SYSTEMS : DESIGN_SYSTEMS;
  const prefixed = pool
    .filter(ds => ds.basePath)
    .sort((a, b) => b.basePath.length - a.basePath.length);
  const hit = prefixed.find(ds =>
    pathname === ds.basePath || pathname.startsWith(`${ds.basePath}/`),
  );
  if (hit) return hit;
  return pool.find(ds => !ds.basePath) ?? DESIGN_SYSTEMS[0] ?? pool[0];
}
