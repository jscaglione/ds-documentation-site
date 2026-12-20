import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { useMainNavigation } from "../contexts/MainNavigationContext";
import { redirectForMainNavigation } from "../lib/resolveNavigation";

/** Send hidden or remapped section URLs to the live public path. */
export function useMainNavigationRedirect(): void {
  const location = useLocation();
  const navigate = useNavigate();
  const { resolved, loaded } = useMainNavigation();

  useEffect(() => {
    if (!loaded) return;
    const next = redirectForMainNavigation(location.pathname, resolved);
    if (!next || next === location.pathname) return;
    navigate(next, { replace: true });
  }, [loaded, location.pathname, resolved, navigate]);
}
