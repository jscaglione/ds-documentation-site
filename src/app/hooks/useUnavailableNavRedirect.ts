import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { useEditMode } from "../contexts/EditModeContext";
import { useSegment } from "../contexts/SegmentContext";
import {
  isUnavailableNavPath,
  redirectForUnavailableNavPath,
} from "../lib/navDeletion";

/**
 * Leave a deleted draft or hidden built-in page. Waits for the first
 * `doc_state` read so a live draft is not treated as missing.
 */
export function useUnavailableNavRedirect(): boolean {
  const location = useLocation();
  const navigate = useNavigate();
  const { loading, hiddenNavItems, addedNavItems, addedNavGroups, navOrder } = useEditMode();
  const { activeSegment } = useSegment();

  const unavailable =
    !loading &&
    isUnavailableNavPath(location.pathname, {
      hiddenNavItems,
      addedNavItems,
      addedNavGroups,
      navOrder,
      activeSegmentId: activeSegment.id,
    });

  useEffect(() => {
    if (loading) return;
    const plan = redirectForUnavailableNavPath(location.pathname, {
      hiddenNavItems,
      addedNavItems,
      addedNavGroups,
      navOrder,
      activeSegmentId: activeSegment.id,
    });
    if (!plan) return;
    navigate(plan.to, { replace: plan.replace });
  }, [loading, location.pathname, hiddenNavItems, addedNavItems, addedNavGroups, navOrder, activeSegment.id, navigate]);

  return unavailable;
}
