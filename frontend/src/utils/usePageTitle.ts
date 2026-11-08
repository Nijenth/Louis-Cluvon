// Sets the browser tab title for the current page.
// Pass null on the homepage to show just the brand.
import { useEffect } from "react";

export const SITE_NAME = "Louis Cluvon";

export function usePageTitle(title: string | null) {
  useEffect(() => {
    document.title = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME} | Luxury Fashion`;
  }, [title]);
}
