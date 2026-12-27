/** Run once the page has loaded and the browser has nothing more urgent to do. */
export function whenIdle(callback) {
  const schedule = () =>
    window.requestIdleCallback ? window.requestIdleCallback(callback, { timeout: 2000 }) : setTimeout(callback, 300);
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
}

const INTERACTIONS = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart"];

/** Run when the visitor first does something, or after `fallbackMs` if they only look. */
export function onFirstInteraction(callback, fallbackMs) {
  const run = () => {
    clearTimeout(timer);
    INTERACTIONS.forEach((type) => window.removeEventListener(type, run));
    whenIdle(callback);
  };
  const timer = setTimeout(run, fallbackMs);
  INTERACTIONS.forEach((type) => window.addEventListener(type, run, { passive: true }));
}
