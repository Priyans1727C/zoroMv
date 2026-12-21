import api from "../../../api/client";
import { posterPathFromUrl, tmdbImage } from "../../../api/images";

const MAX_GENRES = 10;

/** API item -> the shape the UI already uses (same as the localStorage entries). */
export const fromApi = (item) => ({
  id: item.tmdb_id,
  mediaType: item.media_type,
  title: item.title,
  posterPath: item.poster_path,
  posterUrl: tmdbImage(item.poster_path, "w342"),
  year: item.year ? String(item.year) : undefined,
  genres: item.genres ?? [],
  season: item.season ?? undefined,
  episode: item.episode ?? undefined,
  server: item.server ?? undefined,
  progress:
    item.position_seconds != null && item.duration_seconds
      ? Math.round((item.position_seconds / item.duration_seconds) * 100)
      : undefined,
  lastWatched: Date.parse(item.last_watched_at),
});

const toYear = (year) => {
  const value = Number.parseInt(year, 10);
  return value >= 1870 && value <= 2100 ? value : null;
};

/** UI item -> request body fields shared by PUT and import. */
function toApiFields(item) {
  const isTv = item.mediaType === "tv";
  return {
    title: String(item.title ?? "").slice(0, 300) || "Untitled",
    poster_path: item.posterPath ?? posterPathFromUrl(item.posterUrl),
    year: toYear(item.year),
    genres: (item.genres ?? [])
      .filter((g) => typeof g === "string" && g.trim())
      .map((g) => g.trim().slice(0, 40))
      .slice(0, MAX_GENRES),
    season: isTv ? Number(item.season ?? 1) : null,
    episode: isTv ? Number(item.episode ?? 1) : null,
    ...(item.server && { server: item.server }),
  };
}

export async function fetchHistory(limit = 50) {
  const { data } = await api.get("/me/history", { params: { limit } });
  return data.map(fromApi);
}

export async function recordHistory(item) {
  const { data } = await api.put(`/me/history/${item.mediaType}/${item.id}`, toApiFields(item));
  return fromApi(data);
}

export async function removeHistory(mediaType, id) {
  await api.delete(`/me/history/${mediaType}/${id}`);
}

export async function clearHistory() {
  await api.delete("/me/history");
}

/** Merge a guest's localStorage list into the account. Returns {imported, skipped_older, invalid}. */
export async function importHistory(items) {
  const payload = items.slice(0, 50).map((item) => ({
    media_type: item.mediaType,
    tmdb_id: Number(item.id),
    last_watched_at: item.lastWatched ?? Date.now(),
    ...toApiFields(item),
  }));
  const { data } = await api.post("/me/history/import", { items: payload });
  return data;
}
