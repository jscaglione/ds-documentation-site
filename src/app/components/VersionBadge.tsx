import { RELEASE_CHANNEL_LABEL, versionBadgeText } from "../lib/release";

export function BetaPill() {
  return (
    <span
      className="px-1.5 py-px"
      style={{
        fontFamily: "var(--font-mono)",
        fontSize: "0.5625rem",
        fontWeight: 700,
        textTransform: "uppercase",
        letterSpacing: "0.07em",
        background: "var(--warning-muted)",
        color: "var(--warning-foreground)",
        borderRadius: "var(--radius)",
      }}
    >
      {RELEASE_CHANNEL_LABEL}
    </span>
  );
}

export function VersionBadge({
  text = versionBadgeText(),
  showBeta = true,
}: {
  text?: string;
  showBeta?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span>{text}</span>
      {showBeta && <BetaPill />}
    </span>
  );
}
