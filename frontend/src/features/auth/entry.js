import { hasSessionHint } from "../../api/client";

/** First visits start on /login. This remembers that the visitor signed in or chose to be a guest. */
const ENTERED_KEY = "zoromv_entered";
const WATCHED_KEY = "continue_watching"; // Written by the player, so its owner has been here before.

export function markEntered() {
  localStorage.setItem(ENTERED_KEY, "1");
}

export function hasEntered() {
  if (localStorage.getItem(ENTERED_KEY) === "1") return true;
  // People who used the site before this page existed aren't first-time visitors.
  if (!hasSessionHint() && !localStorage.getItem(WATCHED_KEY)) return false;
  markEntered();
  return true;
}
