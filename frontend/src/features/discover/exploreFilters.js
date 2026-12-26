import { GENRES } from "../shared/constants/helper";

const SHARED = [16, 35, 80, 99, 18, 10751, 9648, 37];
const MOVIE = [28, 12, 14, 36, 27, 10402, 10749, 878, 53, 10752];
const TV = [10759, 10762, 10764, 10765, 10768];

const toOptions = (ids) =>
  ids.map((id) => ({ value: String(id), label: GENRES[id] })).sort((a, b) => a.label.localeCompare(b.label));

/** TMDB uses different genre ids for movies and series. */
const MOVIE_GENRES = toOptions([...SHARED, ...MOVIE]);
/** "all" (search only) offers the movie genres; `matchesFilters` finds the series equivalent. */
export const GENRE_OPTIONS = { movie: MOVIE_GENRES, tv: toOptions([...SHARED, ...TV]), all: MOVIE_GENRES };
const SERIES_GENRE = { 28: 10759, 12: 10759, 14: 10765, 878: 10765, 10752: 10768 };

const thisYear = new Date().getFullYear();

export const FILTERS = [
  {
    key: "sort",
    label: "Sort by",
    options: [
      { value: "", label: "Most popular" },
      { value: "rating", label: "Highest rated" },
      { value: "newest", label: "Newest" },
      { value: "oldest", label: "Oldest" },
    ],
  },
  {
    key: "year",
    label: "Year",
    options: [
      { value: "", label: "Any year" },
      ...Array.from({ length: 40 }, (_, i) => ({ value: String(thisYear - i), label: String(thisYear - i) })),
    ],
  },
  {
    key: "rating",
    label: "Rating",
    options: [
      { value: "", label: "Any rating" },
      { value: "6", label: "6 and up" },
      { value: "7", label: "7 and up" },
      { value: "8", label: "8 and up" },
    ],
  },
  {
    key: "lang",
    label: "Language",
    options: [
      { value: "", label: "Any language" },
      { value: "en", label: "English" },
      { value: "hi", label: "Hindi" },
      { value: "ja", label: "Japanese" },
      { value: "ko", label: "Korean" },
      { value: "fr", label: "French" },
      { value: "es", label: "Spanish" },
    ],
  },
];

const allowed = (options, value) => (options.some((o) => o.value === value) ? value : "");

/** Filters from the URL. Unknown values are dropped. */
export function readFilters(searchParams) {
  const type = searchParams.get("type") === "tv" ? "tv" : "movie";
  const filters = { type, genre: allowed(GENRE_OPTIONS[type], searchParams.get("genre")) };
  for (const { key, options } of FILTERS) filters[key] = allowed(options, searchParams.get(key) ?? "");
  return filters;
}

/** /explore URL for a set of filters, leaving out the empty ones. */
export function exploreUrl(filters) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  return `/explore?${params}`;
}

export function toDiscoverParams({ type, genre, sort, year, rating, lang }) {
  const date = type === "tv" ? "first_air_date" : "primary_release_date";
  const sortBy = {
    rating: "vote_average.desc",
    newest: `${date}.desc`,
    oldest: `${date}.asc`,
  }[sort] ?? "popularity.desc";
  // Without a vote floor, "highest rated" is titles with a single 10/10 vote.
  const minVotes = sort === "rating" ? 300 : rating || sort ? 50 : 0;

  return {
    sort_by: sortBy,
    include_adult: false,
    ...(genre && { with_genres: genre }),
    ...(year && { [type === "tv" ? "first_air_date_year" : "primary_release_year"]: year }),
    ...(rating && { "vote_average.gte": rating }),
    ...(lang && { with_original_language: lang }),
    ...(minVotes && { "vote_count.gte": minVotes }),
    ...(sort === "newest" && { [`${date}.lte`]: new Date().toISOString().slice(0, 10) }),
  };
}

/* ── Search ──
   TMDB's search only understands the words, the type and (for one type) the year,
   so the rest is checked here against the results. */

export const SEARCH_SORT = {
  ...FILTERS.find((filter) => filter.key === "sort"),
  options: [
    { value: "", label: "Best match" },
    { value: "rating", label: "Highest rated" },
    { value: "newest", label: "Newest" },
    { value: "oldest", label: "Oldest" },
  ],
};

/** Search filters from the URL; `type` is "all", "movie" or "tv". */
export function readSearchFilters(searchParams) {
  const type = ["movie", "tv"].find((t) => t === searchParams.get("type")) ?? "all";
  const filters = { type, genre: allowed(GENRE_OPTIONS[type], searchParams.get("genre")) };
  for (const { key, options } of FILTERS) filters[key] = allowed(options, searchParams.get(key) ?? "");
  return filters;
}

export function searchUrl(q, { type, ...filters } = {}) {
  const params = { q, type: type === "all" ? "" : type, ...filters };
  return `/search?${new URLSearchParams(Object.entries(params).filter(([, value]) => value))}`;
}

const MIN_VOTES = 10; // a 10/10 from one person isn't a rating

export function matchesFilters(item, { genre, year, rating, lang }) {
  if (genre) {
    const wanted = item.type === "tv" ? [Number(genre), SERIES_GENRE[genre]] : [Number(genre)];
    if (!item.genresIds?.some((id) => wanted.includes(id))) return false;
  }
  if (year && item.year !== year) return false;
  if (rating && !(item.voteCount >= MIN_VOTES && Number(item.rating) >= Number(rating))) return false;
  return !lang || item.language === lang;
}

const score = (item) => (item.voteCount >= MIN_VOTES ? Number(item.rating) : 0);

/** Sorted copy. Titles without a date go last either way. */
export function sortTitles(items, sort) {
  if (sort === "rating") return [...items].sort((a, b) => score(b) - score(a));
  if (sort !== "newest" && sort !== "oldest") return items;
  const direction = sort === "newest" ? -1 : 1;
  return [...items].sort((a, b) => {
    if (!a.releaseDate || !b.releaseDate) return Number(!a.releaseDate) - Number(!b.releaseDate);
    return direction * a.releaseDate.localeCompare(b.releaseDate);
  });
}
