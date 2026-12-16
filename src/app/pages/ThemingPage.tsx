import { DocPage, DocSection, CodeBlock } from "../components/DocPage";

export function ThemingPage() {
  return (
    <DocPage pageId="theming"
      title="Theming"
      description="Override CSS custom properties to apply your brand color, radius, and typography to all components instantly."
      status="stable"
    >
      <DocSection
        id="how-it-works"
        title="How it works"
        description="Every component reads from a flat set of CSS custom properties. Override them in your own stylesheet and the changes cascade everywhere."
      >
        <CodeBlock
          language="css"
          code={`/* src/styles/theme.css */
:root {
  /* Replace with your brand's primary color */
  --primary: #7C3AED;
  --primary-foreground: #FFFFFF;

  /* Tighten or loosen border radius */
  --radius: 0.5rem;

  /* Override background for a slightly warm feel */
  --background: #FDFCFB;
  --card: #FFFFFF;
}`}
        />
      </DocSection>

      <DocSection
        id="dark-mode"
        title="Light and dark"
        description="Semantic tokens are a light and a dark value. The used color-scheme picks one. Pin it with data-theme, or leave it on system and the page follows the device."
      >
        <CodeBlock
          language="css"
          code={`/* Primitives. A custom theme overrides these. */
:root {
  --ds-color-background-light: #E6E7EC;
  --ds-color-background-dark: #12131A;
  --background: light-dark(
    var(--ds-color-background-light),
    var(--ds-color-background-dark)
  );
  color-scheme: light dark;
}

/* Explicit choice. "system" keeps color-scheme: light dark. */
:root[data-theme="dark"] { color-scheme: dark; }
:root[data-theme="light"] { color-scheme: light; }`}
        />
        <div style={{ marginTop: "16px" }}>
          <CodeBlock
            language="html"
            code={`<html data-theme="system">
  <head>
    <meta name="color-scheme" content="light dark">
  </head>
</html>`}
          />
        </div>
      </DocSection>

      <DocSection
        id="typography"
        title="Typography overrides"
        description="Set your own font family by overriding the font variables."
      >
        <CodeBlock
          language="css"
          code={`/* src/styles/fonts.css */
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

:root {
  --font-sans: 'Inter', system-ui, sans-serif;
  --font-mono: 'JetBrains Mono', monospace;
}`}
        />
      </DocSection>

      <DocSection
        id="token-reference"
        title="Token reference"
        description="All overridable tokens and their default values."
      >
        <div
          style={{
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            overflowX: "auto",
            maxWidth: "100%",
          }}
        >
          <table style={{ width: "100%", minWidth: "32rem", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: "var(--muted)" }}>
                {["Token", "Default", "Usage"].map(h => (
                  <th
                    key={h}
                    style={{
                      padding: "8px 16px",
                      textAlign: "left",
                      fontFamily: "var(--font-sans)",
                      fontSize: "0.6875rem",
                      fontWeight: 600,
                      textTransform: "uppercase",
                      letterSpacing: "0.07em",
                      color: "var(--muted-foreground)",
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                { token: "--primary", default: "#2B3FE7", usage: "Main interactive color" },
                { token: "--background", default: "#E6E7EC", usage: "Page background" },
                { token: "--sidebar", default: "#E6E7EC", usage: "Sidebar. Same gray as the page" },
                { token: "--card", default: "#FFFFFF", usage: "Cards" },
                { token: "--topbar", default: "#FFFFFF", usage: "Top bar" },
                { token: "--input-background", default: "#FFFFFF", usage: "Fields on the page. Dark mode is one step lighter than the page" },
                { token: "--foreground", default: "#0E0F16", usage: "Primary text" },
                { token: "--muted-foreground", default: "#636474", usage: "Secondary text, labels" },
                { token: "--border", default: "8% ink", usage: "Dividers, cards, inputs, buttons" },
                { token: "--border-strong", default: "same as --border", usage: "Reserved. Follows the hairline until a theme overrides it" },
                { token: "--radius", default: "0.25rem", usage: "Base border radius" },
                { token: "--font-sans", default: "'Plus Jakarta Sans'", usage: "UI text family" },
                { token: "--font-mono", default: "'JetBrains Mono'", usage: "Code, labels, tabular data" },
              ].map((row, i) => (
                <tr
                  key={row.token}
                  style={{
                    background: i % 2 === 0 ? "var(--card)" : "transparent",
                    borderBottom: i < 12 ? "1px solid var(--border)" : "none",
                  }}
                >
                  <td style={{ padding: "10px 16px" }}>
                    <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.8125rem", color: "var(--primary)" }}>
                      {row.token}
                    </code>
                  </td>
                  <td style={{ padding: "10px 16px" }}>
                    <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "var(--muted-foreground)" }}>
                      {row.default}
                    </code>
                  </td>
                  <td style={{ padding: "10px 16px", fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--foreground)" }}>
                    {row.usage}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DocSection>
    </DocPage>
  );
}
