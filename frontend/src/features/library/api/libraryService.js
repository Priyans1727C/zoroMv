import api from "../../../api/client";
import { posterPathFromUrl, tmdbImage } from "../../../api/images";

/** URL list names on the API. "watchlist" is "My List" in the UI. */
export const LISTS = {
  watchlist: { key: "watchlist", label: "My List", path: "/my-list" },
  favourites: { key: "favourites", label: "Favourites", path: "/favourites" },
};

/** API item -> the card shape the UI uses (same as the TMDB mappers). */
export const fromApi = (item) => ({
  id: item.tmdb_id,
  type: item.media_type,
  mediaType: item.media_type,
  title: item.title,
  posterPath: item.poster_path,
  posterUrl: tmdbImage(item.poster_path, "w500"),
  year: item.year ? String(item.year) : undefined,
  genres: item.genres ?? [],
  rating: item.rating != null ? item.rating.toFixed(1) : undefined,
  addedAt: item.added_at,
});

const toYear = (year) => {
  const value = Number.parseInt(year, 10);
  return value >= 1870 && value <= 2100 ? value : null;
};

const toRating = (rating) => {
  const value = Number(rating);
  return Number.isFinite(value) && value >= 0 && value <= 10 ? Math.round(value * 10) / 10 : null;
};

/** Any card/detail item -> the snapshot the API stores. */
const toSnapshot = (item) => ({
  title: String(item.title ?? item.name ?? "").slice(0, 300) || "Untitled",
  poster_path: item.posterPath ?? posterPathFromUrl(item.posterUrl),
  year: toYear(item.year),
  genres: (item.genres ?? [])
    .filter((g) => typeof g === "string" && g.trim())
    .map((g) => g.trim().slice(0, 40))
    .slice(0, 10),
  rating: toRating(item.rating),
});

export async function fetchLibraryPage(list, { page = 1, limit = 20, mediaType } = {}) {
  const { data } = await api.get(`/me/library/${list}`, {
    params: { page, limit, ...(mediaType && { media_type: mediaType }) },
  });
  return { ...data, items: data.items.map(fromApi) };
}

export async function addToLibrary(list, mediaType, item) {
  const { data } = await api.put(`/me/library/${list}/${mediaType}/${item.id}`, toSnapshot(item));
  return fromApi(data);
}

export async function removeFromLibrary(list, mediaType, id) {
  await api.delete(`/me/library/${list}/${mediaType}/${id}`);
}

export async function fetchLibraryStatus(mediaType, id) {
  const { data } = await api.get(`/me/library/status/${mediaType}/${id}`);
  return data; // { watchlist: bool, favourites: bool }
}

/** Status for up to 100 titles in one request, in the order asked. */
export async function fetchLibraryStatusMany(titles) {
  const { data } = await api.post("/me/library/status", {
    items: titles.map(({ mediaType, id }) => ({ media_type: mediaType, tmdb_id: Number(id) })),
  });
  return data; // [{ media_type, tmdb_id, watchlist, favourites }]
}

/*
 * A page of poster cards asks for the status of every card at once. Calls made
 * within BATCH_DELAY_MS of each other are sent as one POST /me/library/status.
 */
const BATCH_DELAY_MS = 10;
const BATCH_LIMIT = 100;
let pending = new Map(); // "movie:550" -> { mediaType, id, waiters: [{resolve, reject}] }
let timer = null;

async function flush() {
  const batch = [...pending.values()];
  pending = new Map();
  timer = null;
  for (let start = 0; start < batch.length; start += BATCH_LIMIT) {
    const chunk = batch.slice(start, start + BATCH_LIMIT);
    try {
      const results = await fetchLibraryStatusMany(chunk);
      const byKey = new Map(results.map((r) => [`${r.media_type}:${r.tmdb_id}`, r]));
      for (const entry of chunk) {
        const found = byKey.get(`${entry.mediaType}:${Number(entry.id)}`);
        const status = { watchlist: Boolean(found?.watchlist), favourites: Boolean(found?.favourites) };
        entry.waiters.forEach((w) => w.resolve(status));
      }
    } catch (error) {
      chunk.forEach((entry) => entry.waiters.forEach((w) => w.reject(error)));
    }
  }
}

/** Same result as fetchLibraryStatus, but batched with other calls made at the same moment. */
export function loadLibraryStatus(mediaType, id) {
  return new Promise((resolve, reject) => {
    const key = `${mediaType}:${Number(id)}`;
    const entry = pending.get(key) ?? { mediaType, id, waiters: [] };
    entry.waiters.push({ resolve, reject });
    pending.set(key, entry);
    timer ??= setTimeout(flush, BATCH_DELAY_MS);
  });
}
