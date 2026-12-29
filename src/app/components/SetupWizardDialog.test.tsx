import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import "../../design-systems";
import { DESIGN_SYSTEMS } from "../../design-systems";
import { SetupWizardDialog } from "./SetupWizardDialog";

function render(props: Partial<Parameters<typeof SetupWizardDialog>[0]> = {}) {
  return renderToStaticMarkup(createElement(SetupWizardDialog, {
    open: true,
    systems: DESIGN_SYSTEMS,
    onClose: () => {},
    onFinish: () => {},
    ...props,
  }));
}

describe("SetupWizardDialog", () => {
  it("renders nothing while closed", () => {
    const html = renderToStaticMarkup(createElement(SetupWizardDialog, {
      open: false,
      systems: DESIGN_SYSTEMS,
      onClose: () => {},
      onFinish: () => {},
    }));
    expect(html).toBe("");
  });

  it("shows the template picker with dialog semantics", () => {
    const html = render();
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("Blank slate");
    expect(html).toContain("Starter scaffold");
    expect(html).toContain("Choose a starting template");
    expect(html).toContain("Include common components");
    expect(html).toContain("Badge, Button, Card, Checkbox, Dialog, Input, Select, Tabs, Toggle, Tooltip");
    expect(html).toContain("Next");
  });

  it("hides the component scaffold option for blank slate", () => {
    const html = render({ initialForm: { template: "blank" } });
    expect(html).not.toContain("Include common components");
  });

  it("shows workspace details on step 2", () => {
    const html = render({ initialForm: { step: 2, name: "Acme UI", theme: "light" } });
    expect(html).toContain("Design system name");
    expect(html).toContain("Acme UI");
    expect(html).toContain("Design system icon");
    expect(html).toContain("Design system version");
    expect(html).toContain("Default theme");
    expect(html).toContain("Open Figma Import after finishing");
    expect(html).toContain("Back");
  });

  it("shows the review summary and re-run warning on step 3", () => {
    const html = render({
      rerun: true,
      initialForm: { step: 3, template: "starter", name: "Acme UI", theme: "system", openFigmaImport: true },
    });
    expect(html).toContain("Review and finish");
    expect(html).toContain("Acme UI");
    expect(html).toContain("Starter scaffold");
    expect(html).toContain("Open Overview, then Figma Import");
    expect(html).toContain("Finish");
    expect(html).toContain("already has documentation");
    expect(html).toContain("Navigation preview");
    expect(html).toContain("Colors");
    expect(html).toContain("Empty — add pages or import from Figma");
    expect(html).toContain("Not included");
  });

  it("shows included components in the step 3 summary and navigation preview", () => {
    const html = render({
      initialForm: {
        step: 3,
        template: "starter",
        name: "Acme UI",
        includeComponentScaffold: true,
      },
    });
    expect(html).toContain("Common components");
    expect(html).toContain("Badge, Button, Card, Checkbox, Dialog, Input, Select, Tabs, Toggle, Tooltip");
    expect(html).toContain("Button");
    expect(html).toContain("Tooltip");
    expect(html).not.toContain("Empty — add pages or import from Figma");
    expect(html).not.toContain("Avatar");
  });
});
