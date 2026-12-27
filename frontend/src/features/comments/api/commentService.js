import api from "../../../api/client";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "Just now", "5m ago", "3h ago", "2d ago", then a date. */
export function timeAgo(iso) {
  const diff = Date.now() - Date.parse(iso);
  if (diff < MINUTE) return "Just now";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** API comment -> the shape the comment components use. */
export const fromApi = (c) => ({
  id: c.id,
  parentId: c.parent_id,
  mediaType: c.media_type,
  tmdbId: c.tmdb_id,
  title: c.title,
  name: c.is_deleted ? "[deleted]" : c.author?.display_name ?? "Deleted user",
  username: c.author?.username,
  avatarUrl: c.author?.avatar_url,
  text: c.is_deleted ? "This comment was deleted." : c.text,
  time: timeAgo(c.created_at),
  createdAt: c.created_at,
  edited: Boolean(c.edited_at),
  spoiler: c.spoiler,
  likes: c.like_count,
  liked: c.liked_by_me,
  replyCount: c.reply_count,
  isMine: c.is_mine,
  reported: Boolean(c.reported_by_me),
  isDeleted: c.is_deleted,
});

const toPage = (data) => ({ items: data.items.map(fromApi), nextCursor: data.next_cursor });

export async function fetchComments({ mediaType, tmdbId, sort = "newest", cursor, limit = 20 }) {
  const { data } = await api.get("/comments", {
    params: { media_type: mediaType, tmdb_id: tmdbId, sort, limit, ...(cursor && { cursor }) },
  });
  return toPage(data);
}

export async function fetchReplies(commentId, { cursor, limit = 20 } = {}) {
  const { data } = await api.get(`/comments/${commentId}/replies`, {
    params: { limit, ...(cursor && { cursor }) },
  });
  return toPage(data);
}

export async function fetchRecentComments({ sort = "newest", limit = 20 } = {}) {
  const { data } = await api.get("/comments/recent", { params: { sort, limit } });
  return data.map(fromApi);
}

export async function postComment({ mediaType, tmdbId, text, spoiler = false, parentId, title }) {
  const { data } = await api.post("/comments", {
    media_type: mediaType,
    tmdb_id: Number(tmdbId),
    text,
    spoiler,
    ...(parentId && { parent_id: parentId }),
    ...(title && { title: String(title).slice(0, 300) }),
  });
  return fromApi(data);
}

export async function editComment(id, { text, spoiler }) {
  const { data } = await api.patch(`/comments/${id}`, {
    ...(text !== undefined && { text }),
    ...(spoiler !== undefined && { spoiler }),
  });
  return fromApi(data);
}

export async function deleteComment(id) {
  await api.delete(`/comments/${id}`);
}

export async function setLike(id, liked) {
  const { data } = liked ? await api.post(`/comments/${id}/like`) : await api.delete(`/comments/${id}/like`);
  return data; // { liked, like_count }
}

export const REPORT_REASONS = [
  { value: "spam", label: "Spam" },
  { value: "harassment", label: "Harassment" },
  { value: "hate", label: "Hate" },
  { value: "spoiler", label: "Unmarked spoiler" },
  { value: "other", label: "Other" },
];

/** Flag a comment for the moderators. Reporting twice is harmless. */
export async function reportComment(id, reason) {
  const { data } = await api.post(`/comments/${id}/report`, { reason });
  return data; // { reported: true }
}
