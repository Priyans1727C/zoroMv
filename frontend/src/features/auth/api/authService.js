import api, { endSession, hasSessionHint, refreshSession, startSession } from "../../../api/client";

export async function register({ email, username, password, displayName }) {
  const { data } = await api.post("/auth/register", {
    email,
    username,
    password,
    ...(displayName?.trim() && { display_name: displayName.trim() }),
  });
  startSession(data);
  return data.user;
}

export async function login({ email, password }) {
  const { data } = await api.post("/auth/login", { email, password });
  startSession(data);
  return data.user;
}

export async function logout() {
  try {
    await api.post("/auth/logout");
  } finally {
    // Sign out locally even if the server can't be reached.
    endSession();
  }
}

/** On page load: restore the session from the refresh cookie, or settle as a guest. */
export async function restoreSession() {
  if (!hasSessionHint()) {
    endSession();
    return null;
  }
  try {
    const { user } = await refreshSession();
    return user;
  } catch (error) {
    // A 401 already ended the session. Offline or server down: browse as a guest
    // for now, but keep the hint so the next page load tries again.
    if (error.response?.status !== 401) endSession({ keepHint: true });
    return null;
  }
}

/** Change the password. Every other device is signed out; this one gets a fresh session. */
export async function changePassword({ currentPassword, newPassword }) {
  const { data } = await api.post("/auth/password", {
    current_password: currentPassword,
    new_password: newPassword,
  });
  startSession(data);
  return data.user;
}

/** Sign out of every device, this one included. */
export async function logoutEverywhere() {
  try {
    await api.post("/auth/logout-all");
  } finally {
    endSession();
  }
}
