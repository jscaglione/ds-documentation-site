import { useEffect, useState, type CSSProperties } from "react";
import { DocSection } from "./DocPage";
import { isSupabaseConfigured, listDesignTokens } from "../lib/api";
import { DRAFTS_CHANGED_EVENT } from "../lib/figma/draftsChanged";
import {
  groupByCollection,
  presentColor,
  presentEffect,
  presentType,
  type ColorTokenView,
  type EffectTokenView,
  type TokenRow,
  type TypeTokenView,
} from "../lib/figma/tokenDisplay";

type LoadStatus = "loading" | "ready" | "error";

function useImportedTokens(typeKey: string) {
  const types = typeKey.split("|");
  const fixture = devFixture(types);
  const [status, setStatus] = useState<LoadStatus>(fixture || !isSupabaseConfigured ? "ready" : "loading");
  const [rows, setRows] = useState<TokenRow[]>(fixture ?? []);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const refresh = () => setReloadKey(key => key + 1);
    window.addEventListener(DRAFTS_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(DRAFTS_CHANGED_EVENT, refresh);
  }, []);

  useEffect(() => {
    const preview = devFixture(typeKey.split("|"));
    if (preview) return;
    if (!isSupabaseConfigured) return;
    let cancel = false;
    listDesignTokens(typeKey.split("|"))
      .then(tokens => {
        if (cancel) return;
        setRows(tokens.map(token => ({
          id: token.id,
          name: token.name,
          collection: token.collection,
          tokenType: token.tokenType,
          value: token.value,
          mode: token.mode,
          status: token.status,
          syncStatus: token.syncStatus,
          removedInFigmaAt: token.removedInFigmaAt,
        })));
        setStatus("ready");
      })
      .catch(() => {
        if (!cancel) setStatus("error");
      });
    return () => {
      cancel = true;
    };
  }, [typeKey, reloadKey]);

  return { status, rows };
}

export function FigmaColorTokens() {
  const { status, rows } = useImportedTokens("color|effect");
  const colors = rows.filter(row => row.tokenType === "color").map(presentColor);
  const effects = rows.filter(row => row.tokenType === "effect").map(presentEffect);

  return (
    <>
      <DocSection
        id="figma-colors"
        title="Figma color styles"
        description="Published color styles imported from Figma. The hand-written tokens above stay as they are."
      >
        <TokenStatus status={status} empty={colors.length === 0} emptyLabel="No published color tokens yet." />
        {status === "ready" && colors.length > 0 && <ColorGrid tokens={colors} />}
      </DocSection>
      {status === "ready" && effects.length > 0 && (
        <DocSection
          id="figma-effects"
          title="Effects"
          description="Shadows and other effect styles imported from Figma."
        >
          <EffectList tokens={effects} />
        </DocSection>
      )}
    </>
  );
}

export function FigmaTypeTokens() {
  const { status, rows } = useImportedTokens("typography");
  const styles = rows.filter(row => row.tokenType === "typography").map(presentType);

  return (
    <DocSection
      id="figma-type"
      title="Figma text styles"
      description="Published text styles imported from Figma. The type scale above stays as it is."
    >
      <TokenStatus status={status} empty={styles.length === 0} emptyLabel="No published text styles yet." />
      {status === "ready" && styles.length > 0 && <TypeList tokens={styles} />}
    </DocSection>
  );
}

function TokenStatus({ status, empty, emptyLabel }: { status: LoadStatus; empty: boolean; emptyLabel: string }) {
  if (status === "loading") return <p style={note}>Loading tokens…</p>;
  if (status === "error") return <p style={note}>Tokens could not be loaded.</p>;
  if (empty) return <p style={note}>{emptyLabel}</p>;
  return null;
}

function ColorGrid({ tokens }: { tokens: ColorTokenView[] }) {
  return (
    <div className="flex flex-col gap-6">
      {groupByCollection(tokens).map(group => (
        <div key={group.collection}>
          <GroupLabel>{group.collection}</GroupLabel>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {group.items.map(token => (
              <div key={token.id} style={card}>
                <div style={{ background: token.css ?? "var(--muted)", height: "60px" }} />
                <div className="px-2.5 py-2" style={{ background: "var(--card)" }}>
                  <TokenTitle name={token.name} draft={token.draft} removed={token.removed} mode={token.mode} />
                  {token.copyText ? <CopyText text={token.copyText} /> : <p style={meta}>{fillLabel(token.fillKind)}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function TypeList({ tokens }: { tokens: TypeTokenView[] }) {
  return (
    <div className="flex flex-col gap-6">
      {groupByCollection(tokens).map(group => (
        <div key={group.collection}>
          <GroupLabel>{group.collection}</GroupLabel>
          <div style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", overflow: "hidden" }}>
            {group.items.map((token, index) => (
              <div
                key={token.id}
                className="flex flex-col gap-2 px-5 py-4"
                style={{
                  borderBottom: index < group.items.length - 1 ? "1px solid var(--border)" : "none",
                  background: index % 2 === 0 ? "var(--card)" : "transparent",
                }}
              >
                <TokenTitle name={token.name} draft={token.draft} removed={token.removed} mode={token.mode} />
                <div
                  style={{
                    fontFamily: token.fontFamily ? `"${token.fontFamily}", var(--font-sans)` : "var(--font-sans)",
                    fontSize: specimenSize(token.fontSize),
                    fontWeight: token.fontWeight ?? 400,
                    lineHeight: token.lineHeight ?? 1.4,
                    color: "var(--foreground)",
                    wordBreak: "break-word",
                  }}
                >
                  The quick brown fox jumps over the lazy dog.
                </div>
                <p style={meta}>
                  {token.fontFamily ?? "Font not stored"}
                  {" · "}
                  {token.fontSize ?? "size not stored"}
                  {" · "}
                  {token.fontWeight ?? "weight not stored"}
                  {" · "}
                  {token.lineHeight ?? "line height not stored"}
                </p>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function EffectList({ tokens }: { tokens: EffectTokenView[] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {tokens.map(token => (
        <div key={token.id} className="p-5" style={card}>
          <div
            style={{
              height: "72px",
              borderRadius: "var(--radius)",
              background: "var(--card)",
              boxShadow: token.shadow ?? "none",
              border: token.shadow ? "none" : "1px dashed var(--border)",
              marginBottom: "12px",
            }}
          />
          <TokenTitle name={token.name} draft={token.draft} removed={token.removed} mode={token.mode} />
          {token.shadow ? <CopyText text={token.shadow} /> : <p style={meta}>No effect stored</p>}
        </div>
      ))}
    </div>
  );
}

function TokenTitle({ name, draft, removed, mode }: { name: string; draft: boolean; removed: boolean; mode: string }) {
  return (
    <div className="flex items-center gap-2 flex-wrap" style={{ marginBottom: "4px" }}>
      <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", fontWeight: 500, color: "var(--foreground)" }}>{name}</span>
      {draft && <Badge label="Draft" color="#9A3412" background="#FFF7ED" />}
      {removed && <Badge label="Removed in Figma" color="var(--danger-foreground)" background="var(--danger-muted)" />}
      {mode && <Badge label={mode} color="var(--muted-foreground)" background="var(--muted)" />}
    </div>
  );
}

function Badge({ label, color, background }: { label: string; color: string; background: string }) {
  return (
    <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.625rem", fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color, background, borderRadius: "var(--radius)", padding: "2px 6px" }}>
      {label}
    </span>
  );
}

function GroupLabel({ children }: { children: string }) {
  return (
    <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--muted-foreground)", marginBottom: "8px" }}>
      {children}
    </p>
  );
}

function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        }).catch(() => undefined);
      }}
      style={{ fontFamily: "var(--font-mono)", fontSize: "0.6875rem", background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)", padding: 0, textAlign: "left" }}
    >
      {copied ? "Copied" : text}
    </button>
  );
}

function fillLabel(kind: string | null): string {
  if (kind === "gradient") return "Gradient";
  if (kind === "image") return "Image fill";
  if (kind === "mixed") return "Mixed fill";
  return "No color stored";
}

function specimenSize(size: string | null): string {
  if (!size) return "1rem";
  const pixels = /^(\d+(?:\.\d+)?)px$/.exec(size);
  if (pixels && Number(pixels[1]) > 40) return "40px";
  return size;
}

function devFixture(types: string[]): TokenRow[] | null {
  if (!import.meta.env.DEV || typeof window === "undefined") return null;
  if (new URLSearchParams(window.location.search).get("fixture") !== "tokens") return null;
  return FIXTURE_TOKENS.filter(token => types.includes(token.tokenType));
}

const FIXTURE_TOKENS: TokenRow[] = [
  {
    id: "color-primary",
    name: "Primary",
    collection: "Brand",
    tokenType: "color",
    mode: "",
    status: "published",
    syncStatus: "in_sync",
    removedInFigmaAt: null,
    value: { fills: [{ color: { r: 0.169, g: 0.247, b: 0.906, a: 1 } }] },
  },
  {
    id: "color-surface",
    name: "Surface",
    collection: "Brand",
    tokenType: "color",
    mode: "Light",
    status: "published",
    syncStatus: "in_sync",
    removedInFigmaAt: null,
    value: { hex: "#F7F7F9" },
  },
  {
    id: "color-draft",
    name: "Accent draft",
    collection: "Brand",
    tokenType: "color",
    mode: "",
    status: "draft",
    syncStatus: "in_sync",
    removedInFigmaAt: null,
    value: { hex: "#F59E0B" },
  },
  {
    id: "color-removed",
    name: "Legacy ink",
    collection: "Brand",
    tokenType: "color",
    mode: "",
    status: "published",
    syncStatus: "removed",
    removedInFigmaAt: "2026-12-15T00:00:00Z",
    value: { hex: "#111111" },
  },
  {
    id: "effect-card",
    name: "Card shadow",
    collection: "Elevation",
    tokenType: "effect",
    mode: "",
    status: "published",
    syncStatus: "in_sync",
    removedInFigmaAt: null,
    value: { effects: [{ type: "DROP_SHADOW", radius: 12, offset: { x: 0, y: 4 }, color: { r: 0.05, g: 0.06, b: 0.09, a: 0.18 } }] },
  },
  {
    id: "type-display",
    name: "Display",
    collection: "Starter",
    tokenType: "typography",
    mode: "",
    status: "published",
    syncStatus: "in_sync",
    removedInFigmaAt: null,
    value: { style: { fontFamily: "Plus Jakarta Sans", fontSize: 40, fontWeight: 700, lineHeightPx: 48, lineHeightUnit: "PIXELS" } },
  },
  {
    id: "type-body",
    name: "Body",
    collection: "Starter",
    tokenType: "typography",
    mode: "",
    status: "published",
    syncStatus: "in_sync",
    removedInFigmaAt: null,
    value: { fontFamily: "Plus Jakarta Sans", fontSize: 15, fontWeight: 400, lineHeight: 1.6 },
  },
  {
    id: "type-draft",
    name: "Caption",
    collection: "Starter",
    tokenType: "typography",
    mode: "",
    status: "draft",
    syncStatus: "removed",
    removedInFigmaAt: "2026-12-15T00:00:00Z",
    value: { figmaNodeId: "2:44", description: "" },
  },
];

const card: CSSProperties = {
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  overflow: "hidden",
  background: "var(--card)",
};

const note: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.875rem",
  color: "var(--muted-foreground)",
  margin: 0,
};

const meta: CSSProperties = {
  fontFamily: "var(--font-mono)",
  fontSize: "0.6875rem",
  color: "var(--muted-foreground)",
  margin: 0,
};
