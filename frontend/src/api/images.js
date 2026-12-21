import { TMDB_IMAGE_BASE_URL } from "./axios";

/** Backend image URL for a TMDB file path such as "/abc.jpg" (or null without one). */
export const tmdbImage = (path, size = "w342") =>
  path ? `${TMDB_IMAGE_BASE_URL}${size}${path.startsWith("/") ? path : `/${path}`}` : null;

const POSTER_FILE = /^[A-Za-z0-9_-]{1,100}\.(?:jpg|jpeg|png|webp)$/;

/** "/abc.jpg" from any poster URL (backend or image.tmdb.org), or null if it doesn't look like one. */
export function posterPathFromUrl(url) {
  if (!url) return null;
  const file = String(url).split(/[?#]/)[0].split("/").pop();
  return POSTER_FILE.test(file) ? `/${file}` : null;
}
