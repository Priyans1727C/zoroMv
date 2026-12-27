import { TMDB_IMAGE_BASE_URL } from "./axios";

/** Backend image URL for a TMDB file path such as "/abc.jpg" (or null without one). */
export const tmdbImage = (path, size = "w342") =>
  path ? `${TMDB_IMAGE_BASE_URL}${size}${path.startsWith("/") ? path : `/${path}`}` : null;

/** The same image in other widths, for `srcSet`. Undefined when the image isn't ours. */
export const tmdbSrcSet = (url, widths) =>
  url?.startsWith(TMDB_IMAGE_BASE_URL)
    ? widths.map((width) => `${TMDB_IMAGE_BASE_URL}w${width}/${url.split("/").pop()} ${width}w`).join(", ")
    : undefined;

/** `srcSet` and `sizes` of a hero backdrop: phones crop a wide image, so they don't need the full one. */
export const backdropSources = (url) => ({
  srcSet: tmdbSrcSet(url, [780, 1280, 1920]),
  sizes: "(max-width: 640px) 440px, (max-width: 1024px) 100vw, 1280px",
});

const POSTER_FILE = /^[A-Za-z0-9_-]{1,100}\.(?:jpg|jpeg|png|webp)$/;

/** "/abc.jpg" from any poster URL (backend or image.tmdb.org), or null if it doesn't look like one. */
export function posterPathFromUrl(url) {
  if (!url) return null;
  const file = String(url).split(/[?#]/)[0].split("/").pop();
  return POSTER_FILE.test(file) ? `/${file}` : null;
}
