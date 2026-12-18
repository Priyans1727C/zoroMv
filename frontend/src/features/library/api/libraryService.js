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
