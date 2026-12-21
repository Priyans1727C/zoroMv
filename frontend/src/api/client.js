/**
 * HTTP client for the zoroMv backend.
 *
 * Auth model:
 * - The access token (15 min JWT) lives only in memory, never in localStorage.
 * - The refresh token is an httpOnly cookie the browser sends to /auth/* by itself.
 * - On a 401 from an authenticated request, the session is refreshed once and the
 *   request retried. Concurrent refreshes share one call: the backend rotates the
 *   refresh token, so a second parallel refresh would be rejected as "already used".
 */
import axios from "axios";

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/+$/, "");

// Set on sign-in, cleared on sign-out. Lets guests skip the refresh call on page load.
const SESSION_HINT_KEY = "zoromv_has_session";

let accessToken = null;
let refreshPromise = null;
const sessionListeners = new Set();

export const hasSessionHint = () => localStorage.getItem(SESSION_HINT_KEY) === "1";

/** Called with the signed-in user, or null when the session ends. Returns an unsubscribe. */
export function onSessionChange(listener) {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

/** Store a TokenOut from register/login/refresh and announce the user. */
export function startSession({ access_token, user }) {
  accessToken = access_token;
  localStorage.setItem(SESSION_HINT_KEY, "1");
  sessionListeners.forEach((listener) => listener(user));
}

/** Sign out locally. `keepHint` keeps the "has session" flag, e.g. when the server was unreachable. */
export function endSession({ keepHint = false } = {}) {
  accessToken = null;
  if (!keepHint) localStorage.removeItem(SESSION_HINT_KEY);
  sessionListeners.forEach((listener) => listener(null));
}

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 15_000,
});

/** Exchange the refresh cookie for a new access token. Rejects (and ends the session) if it can't. */
export function refreshSession() {
  refreshPromise ??= axios
    .post(`${API_BASE_URL}/auth/refresh`, null, { withCredentials: true, timeout: 15_000 })
    .then(({ data }) => {
      startSession(data);
      return data;
    })
    .catch((error) => {
      // A network error isn't proof the session is gone; only a 401 is.
      if (error.response?.status === 401) endSession();
      throw error;
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

const SESSION_CALLS = new Set(["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"]);

api.interceptors.request.use((config) => {
  if (accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error;
    const sentToken = Boolean(config?.headers?.Authorization);
    // Calls that create or end a session; a 401 there is final. /auth/password and
    // /auth/logout-all are ordinary signed-in calls and may refresh and retry.
    const isAuthCall = SESSION_CALLS.has(config?.url);

    if (response?.status === 401 && sentToken && !isAuthCall && !config._retried) {
      config._retried = true;
      delete config.headers.Authorization;
      await refreshSession(); // throws if the session can't be renewed
      return api(config);
    }
    throw error;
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
