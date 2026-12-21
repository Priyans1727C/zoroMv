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
