import api from "../../../api/client";

// Guests have no account to remember this, so their browser does.
const GUEST_READ_KEY = "zoromv_notifications_read_at";

/** { items: [{ id, kind, title, message, link, created_at }], read_at }, newest first. */
export async function fetchNotifications(isGuest) {
  const { data } = await api.get("/notifications");
  return isGuest ? { ...data, read_at: localStorage.getItem(GUEST_READ_KEY) } : data;
}

/** Everything up to this time has been seen. */
export async function markNotificationsRead(isGuest, upTo) {
  if (isGuest) localStorage.setItem(GUEST_READ_KEY, upTo);
  else await api.put("/me/notifications/read", { up_to: upTo });
}
