import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { DESIGN_SYSTEMS } from "../../design-systems";
import { useAuth } from "../contexts/AuthContext";
import {
  DiscoveredStyle,
  FigmaImportReport,
  PreviewComponent,
  figmaDiscardDrafts,
  figmaDiscover,
  figmaImport,
  figmaPreview,
} from "../lib/api";
import { isFigmaUrl } from "../lib/figma/parseFigmaUrl";
import { commitPluginImport, previewPluginImport } from "../lib/figma/persistPluginImport";
import {
  listPluginExport,
  parsePluginExportText,
  type PluginExportV1,
  type PluginImportSkip,
  type PluginListedComponent,
} from "../lib/figma/pluginExport";
import { styleValueSummary } from "../lib/figma/styleValue";

type Step = "url" | "select" | "preview" | "report";
type ImportMode = "url" | "json";

const TOKEN_LABEL: Record<DiscoveredStyle["tokenType"], string> = {
  color: "Color",
  typography: "Typography",
  effect: "Effect",
};

const STYLE_ORDER: DiscoveredStyle["tokenType"][] = ["color", "typography", "effect"];
const MAX_JSON_CHARS = 2_000_000;

interface ImportDiscovery {
  fileName: string;
  components: PluginListedComponent[];
  styles: DiscoveredStyle[];
}

interface JsonTokenPreview {
  nodeId: string;
  label: string;
  tokenType: DiscoveredStyle["tokenType"];
  detail: string;
}

export function FigmaImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { canEdit } = useAuth();
  const [mode, setMode] = useState<ImportMode>("url");
  const [step, setStep] = useState<Step>("url");
  const [url, setUrl] = useState("");
  const [jsonText, setJsonText] = useState("");
  const [jsonFileName, setJsonFileName] = useState("");
  const [parsedExport, setParsedExport] = useState<PluginExportV1 | null>(null);
  const [jsonTokens, setJsonTokens] = useState<JsonTokenPreview[]>([]);
  const [jsonSkipped, setJsonSkipped] = useState<PluginImportSkip[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const dragDepth = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [discovered, setDiscovered] = useState<ImportDiscovery | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<PreviewComponent[]>([]);
  const [progress, setProgress] = useState("");
  const [report, setReport] = useState<FigmaImportReport | null>(null);
  const [runIds, setRunIds] = useState<string[]>([]);
  const [remaining, setRemaining] = useState<string[]>([]);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const components = discovered?.components ?? [];
  const styles = discovered?.styles ?? [];
  const selectedComponents = components.filter(item => selected.has(keyFor(item)));
  const selectedStyles = styles.filter(item => selected.has(keyFor(item)));
  const allKeys = useMemo(
    () => [...components.map(keyFor), ...styles.map(keyFor)],
    [components, styles],
  );

  if (!open) return null;

  function clearErrors() {
    setError("");
    setFormErrors([]);
  }

  function toggle(id: string) {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAll() {
    setSelected(new Set(allKeys));
  }

  function clearSelection() {
    setSelected(new Set());
  }

  async function discover() {
    const trimmed = url.trim();
    if (!isFigmaUrl(trimmed)) {
      clearErrors();
      setError("Paste a figma.com/design, /file, /proto, or /board URL.");
      return;
    }
    setBusy(true);
    clearErrors();
    try {
      const result = await figmaDiscover(trimmed);
      setDiscovered({
        fileName: "",
        components: result.components.map(item => ({ ...item, pageName: "", variantCount: 0 })),
        styles: result.styles,
      });
      setSelected(new Set([
        ...result.components.map(keyFor),
        ...result.styles.map(keyFor),
      ]));
      setJsonTokens([]);
      setJsonSkipped([]);
      setStep("select");
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  function reviewJson() {
    if (!canEdit) {
      clearErrors();
      setError("Only an editor or admin can import from Figma.");
      return;
    }
    if (jsonText.length > MAX_JSON_CHARS) {
      clearErrors();
      setFormErrors(["That export is larger than 2 MB. Export fewer pages or split the library."]);
      return;
    }
    const result = parsePluginExportText(jsonText);
    if (!result.ok) {
      setError("");
      setFormErrors(result.errors);
      setParsedExport(null);
      return;
    }
    const view = listPluginExport(result.value);
    clearErrors();
    setParsedExport(result.value);
    setDiscovered({ fileName: view.fileName, components: view.components, styles: view.styles });
    setSelected(new Set([
      ...view.components.map(keyFor),
      ...view.styles.map(keyFor),
    ]));
    setPreview([]);
    setJsonTokens([]);
    setJsonSkipped([]);
    setReport(null);
    setRunIds([]);
    setStep("select");
  }

  async function readJsonFile(file: File) {
    const jsonName = file.name.toLowerCase().endsWith(".json");
    const jsonType = file.type === "application/json" || file.type === "text/json";
    if (!jsonName && !jsonType) {
      clearErrors();
      setFormErrors(["Choose a .json file."]);
      return;
    }
    if (file.size > MAX_JSON_CHARS) {
      clearErrors();
      setFormErrors(["That file is larger than 2 MB. Export fewer pages or split the library."]);
      return;
    }
    try {
      const text = await file.text();
      setJsonText(text);
      setJsonFileName(file.name);
      clearErrors();
      setParsedExport(null);
    } catch {
      clearErrors();
      setFormErrors(["Could not read that file."]);
    }
  }

  function onJsonDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragDepth.current = 0;
    setDragOver(false);
    const files = [...event.dataTransfer.files];
    if (files.length !== 1) {
      clearErrors();
      setFormErrors(["Drop one .json file."]);
      return;
    }
    void readJsonFile(files[0]);
  }

  async function continueJsonPreview() {
    if (!parsedExport || !canEdit || selectedComponents.length + selectedStyles.length === 0) return;
    setBusy(true);
    clearErrors();
    try {
      const plan = await previewPluginImport({
        exported: parsedExport,
        componentNodeIds: selectedComponents.map(item => item.nodeId),
        styleNodeIds: selectedStyles.map(item => item.nodeId),
        reserved: reservedPages(),
        canEdit,
      });
      setPreview(plan.components.map(item => item.preview));
      setJsonTokens(plan.tokens.map(token => ({
        nodeId: token.nodeId,
        label: token.summaryName,
        tokenType: token.tokenType,
        detail: styleValueSummary(token.row.value),
      })));
      setJsonSkipped(plan.skipped);
      setStep("preview");
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function continueToPreview() {
    if (mode === "json") {
      await continueJsonPreview();
      return;
    }
    if (!discovered || selectedComponents.length + selectedStyles.length === 0) return;
    setBusy(true);
    clearErrors();
    try {
      if (selectedComponents.length === 0) {
        setPreview([]);
        setStep("preview");
        return;
      }
      const reserved = reservedPages();
      const result = await figmaPreview({
        url: url.trim(),
        nodeIds: selectedComponents.map(item => item.nodeId),
        reservedDisplayNames: reserved.displayNames,
        reservedSlugs: reserved.slugs,
      });
      setPreview(result.components);
      setStep("preview");
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function runJsonImport() {
    if (!parsedExport || !canEdit) {
      setError("Only an editor or admin can import from Figma.");
      return;
    }
    setBusy(true);
    clearErrors();
    setStep("report");
    setProgress("Saving drafts…");
    try {
      const result = await commitPluginImport({
        exported: parsedExport,
        componentNodeIds: selectedComponents.map(item => item.nodeId),
        styleNodeIds: selectedStyles.map(item => item.nodeId),
        reserved: reservedPages(),
        canEdit,
      });
      setRunIds(result.runId ? [result.runId] : []);
      setReport(result);
      setRemaining([]);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setProgress("");
      setBusy(false);
    }
  }

  async function discardImport() {
    setBusy(true);
    clearErrors();
    try {
      const result = await figmaDiscardDrafts({ runIds });
      setConfirmDiscard(false);
      setReport(null);
      setRunIds([]);
      setError("");
      setProgress(`Discarded ${result.discardedComponents} components and ${result.discardedTokens} tokens.`);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function runImport(ids: string[], includeStyles: boolean) {
    if (mode === "json") {
      await runJsonImport();
      return;
    }
    setBusy(true);
    clearErrors();
    setStep("report");
    const queue = [...ids];
    const acc = emptyReport();
    const accRunIds: string[] = [];
    let sendStyles = includeStyles;
    try {
      const reserved = reservedPages();
      while (queue.length > 0 || sendStyles) {
        const chunk = queue.splice(0, 8);
        const done = ids.length - queue.length;
        setProgress(ids.length > 0 ? `Importing ${Math.min(done, ids.length)} of ${ids.length}…` : "Importing styles…");
        const result = await figmaImport({
          url: url.trim(),
          nodeIds: chunk,
          styles: sendStyles ? selectedStyles.map(style => ({
            nodeId: style.nodeId,
            name: style.name,
            description: style.description,
            tokenType: style.tokenType,
          })) : [],
          reservedDisplayNames: reserved.displayNames,
          reservedSlugs: reserved.slugs,
        });
        sendStyles = false;
        mergeReport(acc, result);
        if (result.runId) accRunIds.push(result.runId);
        if (result.status === "rate_limited") {
          setRemaining([...result.remainingNodeIds, ...queue]);
          acc.status = "rate_limited";
          acc.retryAfter = result.retryAfter;
          break;
        }
        setRemaining([]);
      }
      setRunIds(accRunIds);
      setReport({ ...acc });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setProgress("");
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(15, 23, 42, 0.45)" }}
      onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="figma-import-title"
        className={`flex flex-col w-full ${mode === "json" ? "max-w-2xl" : "max-w-xl"}`}
        onDragOver={event => event.preventDefault()}
        onDrop={event => event.preventDefault()}
        style={{
          background: "var(--card)",
          borderRadius: "var(--radius)",
          border: "1px solid var(--border)",
          maxHeight: "min(80vh, 720px)",
          boxShadow: "0 16px 40px rgba(15, 23, 42, 0.18)",
        }}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4" style={{ borderBottom: "1px solid var(--border)" }}>
          <div>
            <h2 id="figma-import-title" style={{ fontFamily: "var(--font-sans)", fontSize: "1.05rem", fontWeight: 600, color: "var(--foreground)", margin: 0 }}>
              Import from Figma
            </h2>
            <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: "4px 0 0" }}>
              {step === "url" && mode === "url" && "Paste a file URL to list components and styles."}
              {step === "url" && mode === "json" && "Upload or paste a JSON export from the local Figma plugin. Nothing is sent to Figma."}
              {step === "select" && (discovered?.fileName ? `Choose what to review from ${discovered.fileName}. Nothing is saved yet.` : "Choose what to review. Nothing is saved yet.")}
              {step === "preview" && "These drafts would be created. Import saves them without publishing."}
              {step === "report" && (progress || "Import report")}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={quietButton}>Close</button>
        </div>

        <div className="flex-1 overflow-auto px-5 py-4" id="panel-import">
          {step === "url" && (
            <div role="tablist" aria-label="Import source" className="flex gap-2 mb-4">
              <button
                type="button"
                role="tab"
                id="tab-url"
                aria-selected={mode === "url"}
                aria-controls="panel-import"
                tabIndex={mode === "url" ? 0 : -1}
                onClick={() => { setMode("url"); clearErrors(); setStep("url"); }}
                onKeyDown={event => onImportTabKey(event, mode, next => { setMode(next); clearErrors(); setStep("url"); })}
                style={tabStyle(mode === "url")}
              >
                Figma URL
              </button>
              <button
                type="button"
                role="tab"
                id="tab-json"
                aria-selected={mode === "json"}
                aria-controls="panel-import"
                tabIndex={mode === "json" ? 0 : -1}
                onClick={() => { setMode("json"); clearErrors(); setStep("url"); }}
                onKeyDown={event => onImportTabKey(event, mode, next => { setMode(next); clearErrors(); setStep("url"); })}
                style={tabStyle(mode === "json")}
              >
                JSON export
              </button>
            </div>
          )}

          {step === "url" && mode === "url" && (
            <label className="flex flex-col gap-2">
              <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 600, color: "var(--foreground)" }}>
                Figma URL
              </span>
              <input
                type="url"
                value={url}
                autoFocus
                placeholder="https://www.figma.com/design/…"
                onChange={event => { setUrl(event.target.value); clearErrors(); }}
                onKeyDown={event => { if (event.key === "Enter") void discover(); }}
                style={inputStyle}
              />
            </label>
          )}

          {step === "url" && mode === "json" && (
            <div className="flex flex-col gap-3">
              <div
                onDragEnter={event => {
                  if (!dragHasFiles(event.dataTransfer)) return;
                  event.preventDefault();
                  dragDepth.current += 1;
                  setDragOver(true);
                }}
                onDragOver={event => {
                  if (!dragHasFiles(event.dataTransfer)) return;
                  event.preventDefault();
                }}
                onDragLeave={() => {
                  dragDepth.current = Math.max(0, dragDepth.current - 1);
                  if (dragDepth.current === 0) setDragOver(false);
                }}
                onDrop={onJsonDrop}
                style={{
                  border: dragOver ? "1px solid var(--primary)" : "1px dashed var(--border)",
                  borderRadius: "var(--radius)",
                  padding: "12px",
                  background: dragOver ? "var(--muted)" : "transparent",
                }}
              >
                <label className="flex flex-col gap-2" htmlFor="figma-json-file">
                  <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 600, color: "var(--foreground)" }}>
                    JSON file
                  </span>
                  <input
                    id="figma-json-file"
                    type="file"
                    accept=".json,application/json"
                    aria-describedby="figma-json-hint"
                    onChange={event => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) void readJsonFile(file);
                    }}
                    style={inputStyle}
                  />
                </label>
                <p id="figma-json-hint" style={{ ...detailStyle, marginTop: 8 }}>
                  {dragOver ? "Drop the .json file." : "Or drop a .json file here. The file picker works without dragging."}
                </p>
              </div>
              <p role="status" aria-live="polite" style={detailStyle}>
                {jsonFileName ? `Loaded ${jsonFileName}. You can edit the text below before reviewing.` : ""}
              </p>
              <label className="flex flex-col gap-2" htmlFor="figma-json-paste">
                <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 600, color: "var(--foreground)" }}>
                  Or paste JSON
                </span>
                <textarea
                  id="figma-json-paste"
                  value={jsonText}
                  autoFocus
                  rows={8}
                  spellCheck={false}
                  aria-describedby="figma-json-hint"
                  placeholder='{"schemaVersion":1,"fileName":"…","components":[],"styles":[]}'
                  onChange={event => { setJsonText(event.target.value); setJsonFileName(""); clearErrors(); setParsedExport(null); }}
                  style={{ ...inputStyle, resize: "vertical", minHeight: "9rem" }}
                />
              </label>
              <p style={detailStyle}>
                Run Export for docs from figma-plugin/ in Figma Desktop, then copy or download the JSON.
              </p>
            </div>
          )}

          {step === "select" && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <button type="button" onClick={selectAll} style={quietButton}>Select all</button>
                <button type="button" onClick={clearSelection} style={quietButton}>Clear</button>
                <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)" }}>
                  {selected.size} selected
                </span>
              </div>
              {mode === "json" && parsedExport && !parsedExport.fileKey && (
                <p style={detailStyle}>
                  This export has no Figma file key, so the drafts will not be linked to a file. Importing it again creates new drafts.
                </p>
              )}
              <Section title="Components">
                {components.length === 0 && <Empty>No components in this file.</Empty>}
                {components.map(item => (
                  <Row
                    key={keyFor(item)}
                    checked={selected.has(keyFor(item))}
                    onChange={() => toggle(keyFor(item))}
                    title={item.name}
                    meta={item.kind === "component_set" ? "Component set" : "Component"}
                    extra={componentExtra(item)}
                    detail={item.description}
                  />
                ))}
              </Section>
              <Section title="Styles">
                {styles.length === 0 && <Empty>No color, text, or effect styles in this file.</Empty>}
                {STYLE_ORDER.map(type => {
                  const group = styles.filter(item => item.tokenType === type);
                  if (group.length === 0) return null;
                  return (
                    <div key={type} className="mt-2">
                      <h4 style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 600, color: "var(--foreground)", margin: "0 0 2px" }}>
                        {TOKEN_LABEL[type]}
                      </h4>
                      {group.map(item => (
                        <Row
                          key={keyFor(item)}
                          checked={selected.has(keyFor(item))}
                          onChange={() => toggle(keyFor(item))}
                          title={item.name}
                          meta={TOKEN_LABEL[item.tokenType]}
                          detail={item.description}
                        />
                      ))}
                    </div>
                  );
                })}
              </Section>
            </div>
          )}

          {step === "preview" && (
            <div className="flex flex-col gap-4">
              <Section title="Draft pages">
                {preview.length === 0 && <Empty>No component pages in this selection.</Empty>}
                {preview.map(item => (
                  <div key={item.nodeId} className="flex flex-col gap-1 py-2" style={{ borderTop: "1px solid var(--border)" }}>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.875rem", fontWeight: 600, color: "var(--foreground)" }}>
                        {item.displayName}
                      </span>
                      <Badge>Draft</Badge>
                    </div>
                    {item.renamed && (
                      <p style={detailStyle}>
                        “{item.name}” is already used. The new page will be {item.displayName} ({item.slug}).
                      </p>
                    )}
                    {!item.renamed && (
                      <p style={detailStyle}>New draft page at /components/{item.slug}.</p>
                    )}
                    {item.description && <p style={detailStyle}>{item.description}</p>}
                    {item.variantProps.length > 0 && (
                      <p style={detailStyle}>
                        Props: {item.variantProps.map(prop => prop.name).join(", ")}
                      </p>
                    )}
                  </div>
                ))}
              </Section>
              <Section title="Draft tokens">
                {mode === "json" && jsonTokens.length === 0 && <Empty>No styles in this selection.</Empty>}
                {mode === "json" && jsonTokens.map(item => (
                  <div key={item.nodeId} className="flex items-center gap-2 py-2 flex-wrap" style={{ borderTop: "1px solid var(--border)" }}>
                    <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.875rem", color: "var(--foreground)" }}>{item.label}</span>
                    <Badge>Draft</Badge>
                    <span style={detailStyle}>{TOKEN_LABEL[item.tokenType]}</span>
                    {item.detail && item.detail !== "No value" && <span style={detailStyle}>{item.detail}</span>}
                  </div>
                ))}
                {mode === "url" && selectedStyles.length === 0 && <Empty>No styles in this selection.</Empty>}
                {mode === "url" && selectedStyles.map(item => (
                  <div key={item.nodeId} className="flex items-center gap-2 py-2 flex-wrap" style={{ borderTop: "1px solid var(--border)" }}>
                    <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.875rem", color: "var(--foreground)" }}>{item.name}</span>
                    <Badge>Draft</Badge>
                    <span style={detailStyle}>{TOKEN_LABEL[item.tokenType]}</span>
                  </div>
                ))}
              </Section>
              {mode === "json" && jsonSkipped.length > 0 && (
                <Section title="Already saved">
                  {jsonSkipped.map(item => (
                    <p key={`${item.kind}:${item.nodeId}`} style={{ ...detailStyle, padding: "6px 0", borderTop: "1px solid var(--border)" }}>
                      {item.name}: {item.reason}
                    </p>
                  ))}
                </Section>
              )}
            </div>
          )}

          {step === "report" && (
            <div className="flex flex-col gap-3">
              {progress && <p style={detailStyle}>{progress}</p>}
              {report && (
                <>
                  <p style={detailStyle}>
                    {report.status === "rate_limited"
                      ? "Figma rate limit stopped the import. Created drafts were kept. Continue to finish the rest."
                      : report.status === "failed"
                        ? "The import did not finish."
                        : "Import finished. Pages stay drafts until you publish them."}
                  </p>
                  <ReportList title="Created" rows={report.created.map(item => `${item.displayName} · /components/${item.slug}`)} />
                  <ReportList title="Renamed because the name existed" rows={report.renamed.map(item => `${item.name} → ${item.displayName}`)} />
                  <ReportList title="Skipped" rows={report.skipped.map(item => `${item.name}: ${item.reason}`)} />
                  <ReportList title="Failed" rows={report.failed.map(item => `${item.name}: ${item.error}`)} />
                  <p style={detailStyle}>
                    {report.tokensCreated} draft tokens, {report.tokensSkipped} tokens already present
                    {mode === "json"
                      ? ". No thumbnail was requested from Figma."
                      : `, ${report.imagesStored} thumbnails stored.`}
                  </p>
                  <div className="flex items-center gap-3 flex-wrap">
                    <Link to="/components/drafts" style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--primary)" }}>
                      Review drafts
                    </Link>
                    {runIds.length > 0 && (
                      <button type="button" onClick={() => setConfirmDiscard(true)} disabled={busy} style={quietButton}>
                        Discard this import
                      </button>
                    )}
                  </div>
                  {confirmDiscard && (
                    <div className="p-3" style={{ border: "1px solid var(--danger-foreground)", borderRadius: "var(--radius)", background: "var(--danger-muted)" }}>
                      <p style={{ ...detailStyle, color: "var(--danger-foreground)" }}>
                        Discard every draft page and draft token from this import, including thumbnails? Published pages stay. This cannot be undone.
                      </p>
                      <div className="flex items-center gap-2 mt-2">
                        <button type="button" onClick={() => setConfirmDiscard(false)} style={quietButton}>Cancel</button>
                        <button type="button" onClick={() => void discardImport()} disabled={busy} style={quietButton}>
                          {busy ? "Discarding…" : "Discard drafts"}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {(error || formErrors.length > 0) && (
            <div role="alert" className="flex flex-col gap-1" style={{ marginTop: 12 }}>
              {error && (
                <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--danger-foreground)", margin: 0 }}>
                  {error}
                </p>
              )}
              {formErrors.map((item, index) => (
                <p key={`${index}-${item}`} style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--danger-foreground)", margin: 0 }}>
                  {item}
                </p>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-5 py-3" style={{ borderTop: "1px solid var(--border)" }}>
          <div>
            {step !== "url" && (
              <button
                type="button"
                onClick={() => {
                  clearErrors();
                  setStep(step === "report" ? "preview" : step === "preview" ? "select" : "url");
                }}
                style={quietButton}
              >
                Back
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {step === "url" && mode === "url" && (
              <button type="button" onClick={() => void discover()} disabled={busy || !canEdit || !url.trim()} style={primaryButton(busy || !canEdit || !url.trim())}>
                {busy ? "Discovering…" : "Discover"}
              </button>
            )}
            {step === "url" && mode === "json" && (
              <button type="button" onClick={reviewJson} disabled={!canEdit || !jsonText.trim()} style={primaryButton(!canEdit || !jsonText.trim())}>
                Review export
              </button>
            )}
            {step === "select" && (
              <button
                type="button"
                onClick={() => void continueToPreview()}
                disabled={busy || !canEdit || selected.size === 0}
                style={primaryButton(busy || !canEdit || selected.size === 0)}
              >
                {busy ? "Previewing…" : "Preview"}
              </button>
            )}
            {step === "preview" && (
              <button
                type="button"
                onClick={() => void runImport(selectedComponents.map(item => item.nodeId), true)}
                disabled={busy || !canEdit || (selectedComponents.length === 0 && selectedStyles.length === 0)}
                style={primaryButton(busy || !canEdit || (selectedComponents.length === 0 && selectedStyles.length === 0))}
              >
                {busy ? "Importing…" : "Import as drafts"}
              </button>
            )}
            {step === "report" && remaining.length > 0 && !busy && (
              <button type="button" onClick={() => void runImport(remaining, false)} style={primaryButton(false)}>
                Continue after {report?.retryAfter ? `Retry-After ${report.retryAfter}` : "the rate limit"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function emptyReport(): FigmaImportReport {
  return {
    runId: null,
    status: "succeeded",
    retryAfter: null,
    remainingNodeIds: [],
    created: [],
    renamed: [],
    skipped: [],
    failed: [],
    tokensCreated: 0,
    tokensSkipped: 0,
    imagesStored: 0,
  };
}

function mergeReport(into: FigmaImportReport, next: FigmaImportReport) {
  into.created.push(...next.created);
  into.renamed.push(...next.renamed);
  into.skipped.push(...next.skipped);
  into.failed.push(...next.failed);
  into.tokensCreated += next.tokensCreated;
  into.tokensSkipped += next.tokensSkipped;
  into.imagesStored += next.imagesStored;
  into.runId = next.runId;
  if (next.status === "failed" && into.status !== "rate_limited") into.status = "failed";
}

function ReportList({ title, rows }: { title: string; rows: string[] }) {
  if (rows.length === 0) return null;
  return (
    <section>
      <h3 style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted-foreground)", margin: "0 0 4px" }}>
        {title}
      </h3>
      <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
        {rows.map(row => (
          <li key={row} style={detailStyle}>{row}</li>
        ))}
      </ul>
    </section>
  );
}

function reservedPages(): { displayNames: string[]; slugs: string[] } {
  const displayNames: string[] = [];
  const slugs: string[] = [];
  for (const system of DESIGN_SYSTEMS) {
    for (const page of system.components) {
      displayNames.push(page.label);
      slugs.push(page.slug);
    }
  }
  return { displayNames, slugs };
}

function keyFor(item: { kind?: string; nodeId: string }): string {
  return `${item.kind ?? "style"}:${item.nodeId}`;
}

function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Could not reach Figma";
  if (message === "no-token") return "No Figma token is saved. Connect one in Settings, then try again.";
  return message;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted-foreground)", margin: "0 0 6px" }}>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p style={{ ...detailStyle, margin: 0 }}>{children}</p>;
}

function Badge({ children }: { children: ReactNode }) {
  return (
    <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.625rem", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "#9A3412", background: "#FFF7ED", borderRadius: "var(--radius)", padding: "1px 6px" }}>
      {children}
    </span>
  );
}

function componentExtra(item: PluginListedComponent): string {
  const bits: string[] = [];
  if (item.pageName) bits.push(item.pageName);
  if (item.variantCount > 0) bits.push(`${item.variantCount} variant${item.variantCount === 1 ? "" : "s"}`);
  return bits.join(" · ");
}

function onImportTabKey(
  event: KeyboardEvent<HTMLButtonElement>,
  mode: ImportMode,
  setMode: (mode: ImportMode) => void,
) {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  event.preventDefault();
  const next: ImportMode = mode === "url" ? "json" : "url";
  setMode(next);
  document.getElementById(next === "url" ? "tab-url" : "tab-json")?.focus();
}

function Row({
  checked,
  onChange,
  title,
  meta,
  extra,
  detail,
}: {
  checked: boolean;
  onChange: () => void;
  title: string;
  meta: string;
  extra?: string;
  detail: string;
}) {
  return (
    <label className="flex items-start gap-2 py-1.5" style={{ cursor: "pointer" }}>
      <input type="checkbox" checked={checked} onChange={onChange} style={{ marginTop: 3 }} />
      <span className="min-w-0">
        <span className="flex items-center gap-2 flex-wrap">
          <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.875rem", color: "var(--foreground)" }}>{title}</span>
          {meta && <KindBadge>{meta}</KindBadge>}
          {extra && <span style={detailStyle}>{extra}</span>}
        </span>
        {detail && <span style={{ ...detailStyle, display: "block" }}>{detail}</span>}
      </span>
    </label>
  );
}

function KindBadge({ children }: { children: ReactNode }) {
  return (
    <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.625rem", fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--muted-foreground)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "1px 6px" }}>
      {children}
    </span>
  );
}

const detailStyle: React.CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.75rem",
  color: "var(--muted-foreground)",
  margin: 0,
  lineHeight: 1.45,
};

const inputStyle: React.CSSProperties = {
  fontFamily: "var(--font-mono)",
  fontSize: "0.8125rem",
  padding: "8px 10px",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  background: "var(--input-background)",
  color: "var(--foreground)",
  outline: "none",
  width: "100%",
};

const quietButton: React.CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.75rem",
  fontWeight: 500,
  color: "var(--foreground)",
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  padding: "5px 10px",
  cursor: "pointer",
};

function primaryButton(disabled: boolean): React.CSSProperties {
  return {
    fontFamily: "var(--font-sans)",
    fontSize: "0.8125rem",
    fontWeight: 600,
    color: "var(--primary-foreground)",
    background: disabled ? "var(--muted-foreground)" : "var(--primary)",
    border: "none",
    borderRadius: "var(--radius)",
    padding: "7px 14px",
    cursor: disabled ? "not-allowed" : "pointer",
  };
}

function tabStyle(selected: boolean): React.CSSProperties {
  return {
    fontFamily: "var(--font-sans)",
    fontSize: "0.75rem",
    fontWeight: 600,
    color: selected ? "var(--primary)" : "var(--foreground)",
    background: selected ? "color-mix(in srgb, var(--primary) 10%, transparent)" : "var(--card)",
    border: selected ? "1px solid var(--primary)" : "1px solid var(--border)",
    borderRadius: "var(--radius)",
    padding: "6px 10px",
    cursor: "pointer",
  };
}

function dragHasFiles(transfer: DataTransfer): boolean {
  return Array.from(transfer.types).includes("Files");
}
