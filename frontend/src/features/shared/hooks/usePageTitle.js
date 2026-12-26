import { useEffect } from "react";

/** Browser tab title for the page on screen; back to "ZoroMv" when it closes. */
export default function usePageTitle(title) {
  useEffect(() => {
    if (!title) return;
    document.title = `${title} | ZoroMv`;
    return () => { document.title = "ZoroMv"; };
  }, [title]);
}
