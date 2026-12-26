import api from "../../../api/client";

/** Comments with open reports, most reported first. */
export async function fetchReportedComments(limit = 50) {
  const { data } = await api.get("/admin/comments/reports", { params: { limit } });
  return data;
}

/** Keep the comment: clear its reports and unhide it. */
export async function dismissReports(commentId) {
  await api.post(`/admin/comments/${commentId}/dismiss`);
}

/** Remove the comment (admins may delete anyone's). */
export async function deleteReportedComment(commentId) {
  await api.delete(`/comments/${commentId}`);
}

export async function fetchAdminServers() {
  const { data } = await api.get("/admin/streaming/servers");
  return data;
}

export async function updateServer(key, changes) {
  const { data } = await api.patch(`/admin/streaming/servers/${key}`, changes);
  return data;
}

export async function createServer(server) {
  const { data } = await api.post("/admin/streaming/servers", server);
  return data;
}

export async function deleteServer(key) {
  await api.delete(`/admin/streaming/servers/${key}`);
}

export async function fetchStats() {
  const { data } = await api.get("/admin/stats");
  return data;
}

/** One page of accounts. `show` is "all", "admins" or "blocked". */
export async function fetchUsers({ q, show, page }) {
  const { data } = await api.get("/admin/users", { params: { q, show, page, limit: 20 } });
  return data;
}

/** `changes`: { role } and/or { is_active }. */
export async function updateUser(id, changes) {
  const { data } = await api.patch(`/admin/users/${id}`, changes);
  return data;
}

/** One page of every comment, newest first. `userId` limits it to one person's. */
export async function fetchAllComments({ q, userId, page }) {
  const { data } = await api.get("/admin/comments", { params: { q, user_id: userId || undefined, page, limit: 20 } });
  return data;
}

/**
 * One page of what admins sent: { id, kind, title, message, link, created_at, user_id, recipient }.
 * `user_id` is null when it went to everyone.
 */
export async function fetchSentNotifications(page) {
  const { data } = await api.get("/admin/notifications", { params: { page, limit: 20 } });
  return data;
}

/** Send a new one (kind "message" needs `user_id`), or correct the one with this `id`. */
export async function saveNotification({ id, ...values }) {
  const { data } = id
    ? await api.put(`/admin/notifications/${id}`, values)
    : await api.post("/admin/notifications", values);
  return data;
}

export async function deleteNotification(id) {
  await api.delete(`/admin/notifications/${id}`);
}
