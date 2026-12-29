import { Navigate, useLocation } from "react-router";
import { useMainNavigation } from "../contexts/MainNavigationContext";
import { useEditMode } from "../contexts/EditModeContext";
import { DraftPage } from "./DraftPage";
import { findAddedPageByPath } from "../lib/addedPageSlug";
import {
  findSystemRoute,
  matchResolvedSystem,
  redirectForMainNavigation,
} from "../lib/resolveNavigation";

export function DynamicSegmentPage() {
  const location = useLocation();
  const { resolved, loaded } = useMainNavigation();
  const { addedNavItems } = useEditMode();
  const addedPage = findAddedPageByPath(addedNavItems, location.pathname);
  if (addedPage) return <DraftPage pageId={addedPage.id} />;
  const redirect = redirectForMainNavigation(location.pathname, resolved);
  if (redirect && redirect !== location.pathname) {
    return <Navigate to={redirect} replace />;
  }

  const system = matchResolvedSystem(location.pathname, resolved.all);
  if (!system) {
    if (!loaded) return null;
    return (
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
    );
  }

  const route = findSystemRoute(system, location.pathname);
  if (!route) {
    if (!loaded) return null;
    return (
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
    );
  }

  if (route.element) return <>{route.element}</>;
  if (route.Component) {
    const Page = route.Component;
    return <Page />;
  }
  return null;
}
