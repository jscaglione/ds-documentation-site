import type { DesignSystemGuide, DesignSystemPage } from "../../design-systems/types";
import { OverviewPage } from "../pages/OverviewPage";
import { InstallationPage } from "../pages/InstallationPage";
import { ThemingPage } from "../pages/ThemingPage";
import { ColorsPage } from "../pages/ColorsPage";
import { TypographyPage } from "../pages/TypographyPage";
import { SpacingPage } from "../pages/SpacingPage";
import { IconsPage } from "../pages/IconsPage";
import { ButtonPage } from "../pages/ButtonPage";
import { SegmentLandingPage } from "../pages/SegmentLandingPage";
import { WEB_CHANGELOG } from "../../design-systems/web/changelog";
import type { ChangelogEntry } from "../../design-systems/types";
import type { ComponentType } from "react";

export const NAV_TEMPLATE_IDS = [
  "blank",
  "web",
  "mobile",
  "marketing",
  "data",
  "internal",
] as const;

export type NavTemplateId = (typeof NAV_TEMPLATE_IDS)[number];

/**
 * Typed scaffold used when an admin adds a top-level section.
 * Additional templates can be appended to `NAV_TEMPLATES` later.
 */
export interface NavScaffoldTemplate {
  id: NavTemplateId;
  label: string;
  description: string;
  color: string;
  emptySidebar: boolean;
  includeChangelog: boolean;
  overview: {
    label?: string;
    Page: ComponentType;
  };
  guides: DesignSystemGuide[];
  foundations: DesignSystemPage[];
  components: DesignSystemPage[];
  changelog: ChangelogEntry[];
}

export const NAV_TEMPLATES: NavScaffoldTemplate[] = [
  {
    id: "blank",
    label: "Blank",
    description: "Overview landing page only, with an empty sidebar.",
    color: "#2B3FE7",
    emptySidebar: true,
    includeChangelog: false,
    overview: { Page: SegmentLandingPage },
    guides: [],
    foundations: [],
    components: [],
    changelog: [],
  },
  {
    id: "web",
    label: "Web",
    description: "React component library for web applications",
    color: "#2B3FE7",
    emptySidebar: false,
    includeChangelog: true,
    overview: { Page: OverviewPage },
    guides: [
      { slug: "installation", label: "Installation", Page: InstallationPage },
      { slug: "theming", label: "Theming", Page: ThemingPage },
    ],
    foundations: [
      { slug: "colors", label: "Colors", Page: ColorsPage },
      { slug: "typography", label: "Typography", Page: TypographyPage },
      { slug: "spacing", label: "Spacing", Page: SpacingPage },
      { slug: "icons", label: "Icons", Page: IconsPage },
    ],
    components: [
      { slug: "avatar", label: "Avatar", description: "Visual representation of users via image or generated initials." },
      { slug: "badge", label: "Badge", description: "Small status indicators and labels for categorizing or highlighting items." },
      { slug: "button", label: "Button", Page: ButtonPage },
      { slug: "card", label: "Card", description: "Flexible container surfaces for grouping related content and actions." },
      { slug: "checkbox", label: "Checkbox", description: "Selection control for choosing one or more items from a list." },
      { slug: "dialog", label: "Dialog", description: "Modal windows for focused interactions requiring user attention or confirmation." },
      { slug: "dropdown", label: "Dropdown Menu", description: "Contextual menus that reveal a list of options on trigger interaction." },
      { slug: "input", label: "Input", description: "Text input fields for capturing user data, with support for validation states, prefixes, and suffixes." },
      { slug: "progress", label: "Progress", description: "Visual indicator of task completion or loading state." },
      { slug: "select", label: "Select", description: "Dropdown picker for choosing a single value from a list of options." },
      { slug: "slider", label: "Slider", description: "Range input control for selecting a value within a defined range." },
      { slug: "tabs", label: "Tabs", description: "Navigation component for switching between related content panels." },
      { slug: "toggle", label: "Toggle", description: "Binary control for switching between two states." },
      { slug: "tooltip", label: "Tooltip", description: "Contextual information surfaces that appear on hover or focus." },
    ],
    changelog: WEB_CHANGELOG,
  },
  {
    id: "mobile",
    label: "Mobile",
    description: "React Native components for iOS and Android",
    color: "#7C3AED",
    emptySidebar: false,
    includeChangelog: true,
    overview: { Page: SegmentLandingPage },
    guides: [
      { slug: "setup", label: "Setup", description: "Install the React Native package and configure Metro." },
      { slug: "expo", label: "Expo Integration", description: "Use the design system inside an Expo app." },
      { slug: "native-modules", label: "Native Modules", description: "Optional native modules for haptics, camera, and biometrics." },
    ],
    foundations: [
      { slug: "text", label: "Text", description: "Type styles mapped to native Text." },
      { slug: "icon", label: "Icon", description: "Icon set and sizing for iOS and Android." },
    ],
    components: [
      { slug: "button", label: "Button", description: "Pressable action control for React Native." },
      { slug: "input", label: "Input", description: "Text input with native keyboard support." },
      { slug: "switch", label: "Switch", description: "Boolean toggle using the platform switch." },
      { slug: "checkbox", label: "Checkbox", description: "Multi-select control." },
      { slug: "slider", label: "Slider", description: "Range input for native." },
      { slug: "safe-area", label: "SafeAreaView", description: "Insets for notches and home indicators." },
      { slug: "scroll-view", label: "ScrollView", description: "Scrollable content container." },
      { slug: "keyboard-avoiding", label: "KeyboardAvoidingView", description: "Keep inputs visible above the keyboard." },
      { slug: "list", label: "List", description: "Virtualized list of rows." },
      { slug: "section-list", label: "SectionList", description: "Sectioned native list." },
      { slug: "action-sheet", label: "ActionSheet", description: "Platform action sheet." },
      { slug: "bottom-sheet", label: "BottomSheet", description: "Draggable sheet overlay." },
      { slug: "modal", label: "Modal", description: "Full-screen or card modal." },
      { slug: "toast", label: "Toast", description: "Transient feedback message." },
      { slug: "alert", label: "Alert", description: "Native alert dialog." },
      { slug: "haptics", label: "Haptics", description: "Haptic feedback helpers." },
      { slug: "camera", label: "Camera", description: "Camera capture primitive." },
      { slug: "biometrics", label: "Biometrics", description: "Face ID / fingerprint prompt." },
    ],
    changelog: [],
  },
  {
    id: "marketing",
    label: "Marketing",
    description: "Landing page sections and campaign components",
    color: "#0EA875",
    emptySidebar: false,
    includeChangelog: true,
    overview: { Page: SegmentLandingPage },
    guides: [
      { slug: "installation", label: "Installation", description: "Install marketing sections into a site or CMS." },
      { slug: "content", label: "Content Guidelines", description: "Voice, length, and image rules for campaign pages." },
    ],
    foundations: [],
    components: [
      { slug: "hero", label: "Hero", description: "Primary landing-page hero." },
      { slug: "features", label: "Feature Grid", description: "Feature highlights in a responsive grid." },
      { slug: "social-proof", label: "Social Proof", description: "Logos, ratings, and quote clusters." },
      { slug: "pricing", label: "Pricing Table", description: "Plan comparison table." },
      { slug: "faq", label: "FAQ", description: "Expandable frequently asked questions." },
      { slug: "cta", label: "CTA Banner", description: "Full-width call to action." },
      { slug: "footer", label: "Footer", description: "Site footer with links and legal." },
      { slug: "testimonial", label: "Testimonial Card", description: "Quoted customer story." },
      { slug: "stat-counter", label: "Stat Counter", description: "Animated metric." },
      { slug: "video", label: "Video Embed", description: "Responsive video embed." },
      { slug: "logos", label: "Logo Grid", description: "Partner or customer logos." },
      { slug: "team", label: "Team Grid", description: "Team member cards." },
      { slug: "cookie", label: "Cookie Banner", description: "Consent banner." },
      { slug: "announcement", label: "Announcement Bar", description: "Slim top-of-page notice." },
      { slug: "newsletter", label: "Newsletter Form", description: "Email capture form." },
    ],
    changelog: [],
  },
  {
    id: "data",
    label: "Data & Analytics",
    description: "Charts, tables, and data visualization",
    color: "#D97706",
    emptySidebar: false,
    includeChangelog: true,
    overview: { Page: SegmentLandingPage },
    guides: [
      { slug: "setup", label: "Setup", description: "Install chart and table packages." },
      { slug: "formatting", label: "Data Formatting", description: "Number, date, and currency formatters." },
    ],
    foundations: [],
    components: [
      { slug: "bar-chart", label: "Bar Chart", description: "Vertical and horizontal bars." },
      { slug: "line-chart", label: "Line Chart", description: "Time-series line chart." },
      { slug: "area-chart", label: "Area Chart", description: "Filled area series." },
      { slug: "pie-chart", label: "Pie Chart", description: "Part-to-whole pie or donut." },
      { slug: "scatter", label: "Scatter Plot", description: "XY scatter plot." },
      { slug: "heatmap", label: "Heatmap", description: "Matrix heatmap." },
      { slug: "sparkline", label: "Sparkline", description: "Inline trend sparkline." },
      { slug: "kpi-card", label: "KPI Card", description: "Single metric with delta." },
      { slug: "table", label: "Data Table", description: "Sortable, filterable table." },
      { slug: "pagination", label: "Pagination", description: "Page controls for large sets." },
      { slug: "filters", label: "Filters", description: "Faceted filter bar." },
      { slug: "date-range", label: "DateRange Picker", description: "Start and end date picker." },
      { slug: "export", label: "Export Menu", description: "CSV / PNG export actions." },
      { slug: "grid", label: "Dashboard Grid", description: "Dashboard widget layout." },
      { slug: "comparison", label: "Metric Comparison", description: "Side-by-side metric comparison." },
      { slug: "alert-rule", label: "Alert Rule", description: "Threshold alert configuration." },
    ],
    changelog: [],
  },
  {
    id: "internal",
    label: "Internal Tools",
    description: "Admin interfaces, forms, and tooling components",
    color: "#475569",
    emptySidebar: false,
    includeChangelog: true,
    overview: { Page: SegmentLandingPage },
    guides: [
      { slug: "setup", label: "Setup", description: "Install the internal-tools package." },
      { slug: "permissions", label: "Permissions", description: "Role-aware UI and route gates." },
    ],
    foundations: [],
    components: [
      { slug: "form-builder", label: "FormBuilder", description: "Schema-driven form builder." },
      { slug: "dynamic-field", label: "DynamicField", description: "Field renderer for form schemas." },
      { slug: "multistep", label: "MultiStep Form", description: "Wizard with steps and validation." },
      { slug: "validation", label: "Validation Summary", description: "Aggregated form errors." },
      { slug: "file-upload", label: "FileUpload", description: "File picker and upload progress." },
      { slug: "rich-text", label: "RichTextEditor", description: "Formatted text editor." },
      { slug: "app-shell", label: "AppShell", description: "Admin app chrome." },
      { slug: "split-pane", label: "SplitPane", description: "Two-pane layout." },
      { slug: "resizable", label: "ResizablePanel", description: "Drag-to-resize panel." },
      { slug: "command", label: "CommandPalette", description: "Keyboard command palette." },
      { slug: "breadcrumbs", label: "Breadcrumbs", description: "Hierarchy trail." },
      { slug: "alert-banner", label: "Alert Banner", description: "Page-level alert." },
      { slug: "loading", label: "Loading Overlay", description: "Blocking loading state." },
      { slug: "confirm", label: "Confirm Dialog", description: "Destructive-action confirm." },
      { slug: "activity", label: "Activity Feed", description: "Audit / activity stream." },
    ],
    changelog: [],
  },
];

export function isNavTemplateId(value: unknown): value is NavTemplateId {
  return typeof value === "string" && (NAV_TEMPLATE_IDS as readonly string[]).includes(value);
}

export function navTemplateById(id: string | undefined): NavScaffoldTemplate {
  return NAV_TEMPLATES.find(template => template.id === id) ?? NAV_TEMPLATES[0];
}
