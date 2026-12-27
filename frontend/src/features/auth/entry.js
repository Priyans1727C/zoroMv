import { hasSessionHint, onSessionChange } from "../../api/client";

/*
 * Anyone not signed in starts on /login, every time the site is opened. Choosing to be a
 * guest lasts until the page is closed or reloaded, so it is deliberately not stored.
 */
let isGuest = false;

// Signing in ends guest mode. When that session ends, they start on /login again.
onSessionChange((user) => {
  if (user) isGuest = false;
});

/** The visitor pressed "Continue as guest". Ignored for someone signed in. */
export function enterAsGuest() {
  if (!hasSessionHint()) isGuest = true;
}

/** Signed in (or about to be: the session is still being restored), or a guest for this visit. */
export const hasEntered = () => isGuest || hasSessionHint();
