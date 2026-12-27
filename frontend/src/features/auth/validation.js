import { apiErrorMessage } from "../../api/client";

/* Each check returns the problem to show, or "" when the value is fine. */

export const emailProblem = (email) =>
  /^\S+@\S+\.\S+$/.test(email.trim()) ? "" : "Enter a valid email address.";

export const usernameProblem = (username) =>
  /^[a-zA-Z0-9_]{3,30}$/.test(username.trim()) ? "" : "Usernames are 3 to 30 letters, numbers or underscores.";

export const newPasswordProblem = (password) =>
  password.length >= 8 ? "" : "Use at least 8 characters for your password.";

const FIREBASE_MESSAGES = {
  "auth/invalid-credential": "Wrong email or password.",
  "auth/user-not-found": "Wrong email or password.",
  "auth/wrong-password": "Wrong email or password.",
  "auth/email-already-in-use": "This email already has an account. Sign in instead.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/popup-closed-by-user": "", // they changed their mind
  "auth/cancelled-popup-request": "",
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups for this site and try again.",
  "auth/unauthorized-domain": "Google sign-in isn't set up for this address yet. Use your email instead.",
  "auth/network-request-failed": "Can't reach the sign-in service. Check your connection or ad blocker.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.",
  "auth/user-disabled": "This account has been disabled.",
  "auth/expired-action-code": "This link has expired. Ask for a new one.",
  "auth/invalid-action-code": "This link has expired or was already used. Ask for a new one.",
  "auth/weak-password": "Choose a stronger password.",
  "auth/password-does-not-meet-requirements": "Choose a stronger password.",
  "auth/requires-recent-login": "Sign out and in again, then try once more.",
};

/** A sign-in error for the visitor. */
export function authErrorMessage(error) {
  if (error.code?.startsWith("auth/")) {
    return FIREBASE_MESSAGES[error.code] ?? "Something went wrong. Please try again.";
  }
  if ([404, 405].includes(error.response?.status)) return "Sign-in isn't available right now. Try again later.";
  return apiErrorMessage(error);
}
