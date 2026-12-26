import { useEffect } from "react";

/** While active, calls `onDismiss` on Escape or a press outside the element. */
export default function useDismissOnOutsideClick(elementRef, onDismiss, isActive) {
  useEffect(() => {
    if (!isActive) return;
    const handlePointerDown = (event) => { if (elementRef.current && !elementRef.current.contains(event.target)) onDismiss(); };
    const handleKeyDown = (event) => { if (event.key === "Escape") onDismiss(); };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => { document.removeEventListener("mousedown", handlePointerDown); document.removeEventListener("touchstart", handlePointerDown); document.removeEventListener("keydown", handleKeyDown); };
  }, [elementRef, onDismiss, isActive]);
}
