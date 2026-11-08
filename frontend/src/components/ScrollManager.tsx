// ============================================================
// FILE: frontend/src/components/ScrollManager.tsx
// PURPOSE: Single-page apps keep the scroll position between
// pages. Start each new page at the top, or at #section when
// the link has one (for example /services#personalization).
// ============================================================

import { useEffect } from "react";
import { useLocation, useNavigationType } from "react-router";

export default function ScrollManager() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    // Back/forward: let the browser restore where the customer was.
    if (navigationType === "POP" && !hash) {
      return;
    }
    if (hash) {
      // Wait a frame so the new page has rendered its sections.
      const frame = requestAnimationFrame(() => {
        document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
      });
      return () => cancelAnimationFrame(frame);
    }
    window.scrollTo(0, 0);
  }, [pathname, hash, navigationType]);

  return null;
}
