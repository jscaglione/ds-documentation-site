import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { TopBar } from "./TopBar";
import { Sidebar } from "./Sidebar";
import { TableOfContents } from "./TableOfContents";
import { SegmentNav } from "./SegmentNav";
import { EditModeToolbar } from "./EditModeToolbar";
import { AiAssistLauncher } from "./AiAssistPanel";
import { AiAssistProvider } from "../contexts/AiAssistContext";
import { SegmentProvider, useSegment } from "../contexts/SegmentContext";
import { EditModeProvider, useEditMode } from "../contexts/EditModeContext";
import { FigmaEmbedSection } from "./FigmaEmbedSection";
import { BreadcrumbNav, PageNavigation } from "./DocTrail";
import { useNavLayout } from "../hooks/useNavLayout";
import { sectionLabelForPath } from "../lib/navTrail";
import { addedNavGroupsFromEdits, resolveSegmentNav } from "../lib/addedNavGroups";
import { navOrderFromEdits } from "../lib/navOrder";
import { addedPagePath, findAddedPageByPath } from "../lib/addedPageSlug";
import { DraftPage } from "../pages/DraftPage";
import { useUnavailableNavRedirect } from "../hooks/useUnavailableNavRedirect";
import { useMainNavigationRedirect } from "../hooks/useMainNavigationRedirect";
import { useMainNavigation } from "../contexts/MainNavigationContext";
import { SetupWizardHost } from "./SetupWizardHost";
import { AccountApprovalBanner } from "./AccountApprovalBanner";
import { BrandingHead } from "./BrandingHead";

function LayoutInner() {
  const [navOpen, setNavOpen] = useState(false);
  const [expandSection, setExpandSection] = useState<string | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const navLayout = useNavLayout();
  const location = useLocation();
  const { activeSegment } = useSegment();
  const { isEditing, getContent, addedNavItems } = useEditMode();
  const unavailableNavPage = useUnavailableNavRedirect();
  useMainNavigationRedirect();
  useMainNavigation();
  const sectionLabel = sectionLabelForPath(
    location.pathname,
    activeSegment.id,
    resolveSegmentNav(
      activeSegment.nav,
      activeSegment.id,
      addedNavGroupsFromEdits({ "nav-added-groups": getContent("nav-added-groups", "") }),
      navOrderFromEdits({ "nav-order": getContent("nav-order", "") }),
    ),
    addedNavItems,
    getContent,
  );

  useEffect(() => {
    setNavOpen(false);
    setExpandSection(null);
  }, [location.pathname]);

  useEffect(() => {
    if (navLayout === "full") setNavOpen(false);
  }, [navLayout]);

  function toggleNav() {
    returnFocusRef.current = menuButtonRef.current;
    setNavOpen(open => !open);
  }

  return (
    <div className="min-h-screen" style={{ background: "var(--background)" }}>
      <BrandingHead />
      {/* MARKER-MAKE-KIT-INVOKED */}

      {/* Top bar — 56px */}
      <TopBar
        onMobileMenuToggle={toggleNav}
        isMobileMenuOpen={navOpen}
        sectionLabel={sectionLabel}
        menuButtonRef={menuButtonRef}
      />

      {/* Segment nav — 40px, sits at top-14. Hidden on phones; segments live in the drawer. */}
      <SegmentNav />

      {/* Sidebar — full from 1024px, rail from 768px, drawer below that */}
      <Sidebar
        layout={navLayout}
        isOpen={navOpen}
        expandSection={expandSection}
        onClose={() => setNavOpen(false)}
        onOpen={sectionTitle => {
          setExpandSection(sectionTitle);
          setNavOpen(true);
        }}
        returnFocusRef={returnFocusRef}
        menuButtonRef={menuButtonRef}
      />

      {/* TOC — starts at top-24 */}
      <TableOfContents />

      {/* Floating edit toolbar */}
      <EditModeToolbar />

      {/* Main content — padded top by 96px (pt-24) */}
      <div
        className="pt-14 md:pt-24 md:ml-14 lg:ml-60 xl:mr-52 min-w-0 max-w-full overflow-x-clip"
        style={{
          minHeight: "100vh",
          // Subtle amber tint on the content area in edit mode
          background: isEditing
            ? "color-mix(in srgb, #F59E0B 2.5%, var(--background))"
            : "var(--background)",
          transition: "background 0.3s ease",
        }}
      >
        <AccountApprovalBanner />
        <main className="max-w-3xl mx-auto px-4 py-8 md:px-6 md:py-10 min-w-0">
          <div className="flex items-center justify-between gap-3 mb-4">
            <BreadcrumbNav />
            <AiAssistLauncher />
          </div>

          {/* Page content */}
          <div id="doc-content" className="min-w-0 max-w-full">
            {unavailableNavPage ? (
              <p
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "0.9375rem",
                  color: "var(--muted-foreground)",
                  margin: 0,
                }}
              >
                This page is no longer in the documentation.
              </p>
            ) : (() => {
              const addedPage = findAddedPageByPath(addedNavItems, location.pathname);
              const currentPath = location.pathname.replace(/\/+$/, "") || "/";
              if (addedPage && addedPagePath(addedPage) === currentPath) {
                return <DraftPage pageId={addedPage.id} />;
              }
              return <Outlet />;
            })()}
          </div>

          {/* Figma import — always available in edit mode, shown below page content */}
          {!unavailableNavPage && (
            <div className="mt-12 pt-8" style={{ borderTop: "1px solid var(--border)" }}>
              <FigmaEmbedSection pageId={location.pathname} />
            </div>
          )}
        </main>

        {/* Prev / Next navigation */}
        <div
          className="max-w-3xl mx-auto px-4 py-8 mt-8 md:px-6 min-w-0"
          style={{ borderTop: "1px solid var(--border)" }}
        >
          <PageNavigation pathname={location.pathname} />
        </div>
      </div>
    </div>
  );
}

export function Layout() {
  return (
    <EditModeProvider>
      <SegmentProvider>
        <SetupWizardHost>
          <AiAssistProvider>
            <LayoutInner />
          </AiAssistProvider>
        </SetupWizardHost>
      </SegmentProvider>
    </EditModeProvider>
  );
}

