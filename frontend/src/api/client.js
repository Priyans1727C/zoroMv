/**
 * HTTP client for the zoroMv backend.
 *
 * Auth model:
 * - Firebase signs people in and keeps the session in this browser (see features/auth).
 * - Requests of a signed-in user carry a Firebase ID token. Firebase renews it when it
 *   is about to expire; on a 401 it is renewed once more and the request retried.
 */
import axios from "axios";

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/+$/, "");

// Set on sign-in, cleared on sign-out. Lets guests skip loading Firebase on page load.
const SESSION_HINT_KEY = "zoromv_has_session";

let getToken = null; // (refresh: boolean) => Promise<string>, while signed in
const sessionListeners = new Set();

export const hasSessionHint = () => localStorage.getItem(SESSION_HINT_KEY) === "1";

/** Called with the signed-in user, or null when the session ends. Returns an unsubscribe. */
export function onSessionChange(listener) {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

/** Announce the signed-in user. `tokenSource(refresh)` supplies the token for their requests. */
export function startSession(user, tokenSource) {
  getToken = tokenSource;
  localStorage.setItem(SESSION_HINT_KEY, "1");
  sessionListeners.forEach((listener) => listener(user));
}

/** Sign out locally. `keepHint` keeps the "has session" flag, e.g. when the server was unreachable. */
export function endSession({ keepHint = false } = {}) {
  getToken = null;
  if (!keepHint) localStorage.removeItem(SESSION_HINT_KEY);
  sessionListeners.forEach((listener) => listener(null));
}

const api = axios.create({ baseURL: API_BASE_URL, timeout: 15_000 });

api.interceptors.request.use(async (config) => {
  // POST /auth/session brings its own token: the session doesn't exist yet.
  if (getToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${await getToken(Boolean(config._retried))}`;
    config._fromSession = true;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error;
    if (response?.status !== 401 || !config._fromSession) throw error;
    if (config._retried || !getToken) {
      endSession(); // a fresh token was refused too: the session is over
      throw error;
    }
    config._retried = true;
    delete config.headers.Authorization;
    try {
      return await api(config);
    } catch (retryError) {
      // Firebase won't renew the token, e.g. after "log out everywhere" on another device.
      if (retryError.code?.startsWith("auth/") && retryError.code !== "auth/network-request-failed") {
        endSession();
        throw error;
      }
      throw retryError;
    }
  },
);

/** A readable message from the backend's {"error": {...}} body, or a fallback. */
export function apiErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  const body = error?.response?.data?.error;
  if (!body) return error?.response ? fallback : "Can't reach the server. Check your connection.";
  const fieldErrors = Array.isArray(body.details) ? body.details : [];
  if (body.code === "validation_error" && fieldErrors.length) {
    return fieldErrors
      .map((d) => {
        const field = String(d.field ?? "").split(".").pop().replace(/_/g, " ");
        const message = String(d.message ?? "").replace(/^Value error, /, "");
        return field ? `${field}: ${message}` : message;
      })
      .join("\n");
  }
  return body.message || fallback;
}

export default api;
