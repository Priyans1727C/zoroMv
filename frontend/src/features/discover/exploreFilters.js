import { GENRES } from "../shared/constants/helper";

const SHARED = [16, 35, 80, 99, 18, 10751, 9648, 37];
const MOVIE = [28, 12, 14, 36, 27, 10402, 10749, 878, 53, 10752];
const TV = [10759, 10762, 10764, 10765, 10768];

const toOptions = (ids) =>
  ids.map((id) => ({ value: String(id), label: GENRES[id] })).sort((a, b) => a.label.localeCompare(b.label));

/** TMDB uses different genre ids for movies and series. */
export const GENRE_OPTIONS = { movie: toOptions([...SHARED, ...MOVIE]), tv: toOptions([...SHARED, ...TV]) };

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
