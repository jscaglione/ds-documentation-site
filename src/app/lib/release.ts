import { WEB_CHANGELOG } from "../../design-systems/web/changelog";
import type { ChangelogEntry } from "../../design-systems/types";

/** Current site builds are pre-release while the project is in its primary build phase. */
export const RELEASE_CHANNEL = "beta" as const;

export const RELEASE_CHANNEL_LABEL = "Beta";

export const PRERELEASE_SUMMARY =
  "These releases are pre-release / beta builds while the project is in its primary build phase.";

export function latestWebRelease(entries: ChangelogEntry[] = WEB_CHANGELOG): ChangelogEntry {
  const latest = entries[0];
  if (!latest) {
    throw new Error("WEB_CHANGELOG has no entries");
  }
  return latest;
}

export function latestWebVersion(entries: ChangelogEntry[] = WEB_CHANGELOG): string {
  return latestWebRelease(entries).version;
}

export function latestWebReleaseDate(entries: ChangelogEntry[] = WEB_CHANGELOG): string {
  return latestWebRelease(entries).date;
}

/** Compact badge text, e.g. `v2.20.0`. Channel is shown separately as a Beta pill. */
export function versionBadgeText(entries: ChangelogEntry[] = WEB_CHANGELOG): string {
  return `v${latestWebVersion(entries)}`;
}

export function overviewVersionText(entries: ChangelogEntry[] = WEB_CHANGELOG): string {
  return `Version ${latestWebVersion(entries)}`;
}

export function sidebarVersionText(entries: ChangelogEntry[] = WEB_CHANGELOG): string {
  return `Design System ${versionBadgeText(entries)}`;
}

export function sidebarUpdatedText(entries: ChangelogEntry[] = WEB_CHANGELOG): string {
  return `Last updated ${latestWebReleaseDate(entries)}`;
}
