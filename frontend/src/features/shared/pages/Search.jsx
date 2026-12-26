import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Search } from "lucide-react";

import FilterBar from "../../discover/components/FilterBar";
import { GENRE_OPTIONS, SEARCH_SORT, readSearchFilters, searchUrl } from "../../discover/exploreFilters";
import useFilteredTitles from "../../discover/hooks/useFilteredTitles";
import PageHero from "../components/page/PageHero";
import TitleGrid, { Notice } from "../components/page/TitleGrid";
import { chip, field, ghostPill } from "../components/page/styles";
import useAmbientBackdrop from "../hooks/useAmbientBackdrop";

const TYPES = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "Series" },
];
const YEAR_PARAM = { movie: "primary_release_year", tv: "first_air_date_year" };

/** Search box for small screens. The desktop top bar already has one. */
function SearchBox({ initial, type }) {
  const navigate = useNavigate();
  const [value, setValue] = useState(initial);
  return (
    <form
      role="search"
      className="relative lg:hidden"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) navigate(searchUrl(value.trim(), { type }));
      }}
    >
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        enterKeyHint="search"
        aria-label="Search movies and series"
        placeholder="Search movies and series"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className={`${field} rounded-full pl-11`}
      />
    </form>
  );
}

function titlesSource(q, { type, year }) {
  if (!q) return { path: `/trending/${type}/week` };
  const mediaType = type === "all" ? undefined : type;
  return {
    path: `/search/${mediaType ?? "multi"}`,
    params: { query: q, ...(mediaType && year && { [YEAR_PARAM[type]]: year }) },
    mediaType,
    staleTime: 5 * 60_000,
  };
}

/** /search: results for ?q=, or this week's trending titles without it. Filters live in the URL. */
export default function SearchPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const q = (searchParams.get("q") ?? "").trim();
  const filters = readSearchFilters(searchParams);
  const ambient = useAmbientBackdrop(2);
  const { query, items, checked, backdropUrl } = useFilteredTitles(titlesSource(q, filters), filters);
  const hasFilters = Boolean(filters.genre || filters.year || filters.rating || filters.lang);

  // Start from the live URL: after quick clicks, this render's filters can be out of date.
  const update = (change) => {
    const current = readSearchFilters(new URLSearchParams(window.location.search));
    navigate(searchUrl(q, change(current)), { replace: true });
  };
  const setType = (type) =>
    update((current) => ({
      ...current,
      type,
      genre: GENRE_OPTIONS[type].some((g) => g.value === current.genre) ? current.genre : "",
    }));
  const clear = () => update(({ type, sort }) => ({ type, sort }));

  return (
    <div className="flex flex-col gap-6 pb-10">
      <PageHero
        title={q ? `Results for “${q}”` : "Search"}
        description={q ? undefined : "Find a movie or series by its title."}
        backdropUrl={backdropUrl ?? (query.isPending ? undefined : ambient)}
      >
        {TYPES.map(({ value, label }) => (
          <button key={value} onClick={() => setType(value)} aria-pressed={value === filters.type} className={chip(value === filters.type)}>
            {label}
          </button>
        ))}
      </PageHero>
      <SearchBox key={q} initial={q} type={filters.type} />

      <FilterBar
        filters={filters}
        set={(changes) => update((current) => ({ ...current, ...changes }))}
        clear={clear}
        noun="results"
        sort={SEARCH_SORT}
      />

      {!q && <h2 className="text-lg font-bold tracking-tight sm:text-xl lg:text-2xl">Trending this week</h2>}

      <TitleGrid
        query={query}
        items={items}
        empty={
          hasFilters && checked > 0 ? (
            <Notice title="No results match these filters" action={<button onClick={clear} className={ghostPill}>Clear filters</button>}>
              {query.hasNextPage ? `Checked the ${checked} closest results so far.` : "Try removing one of them."}
            </Notice>
          ) : (
            <Notice
              title={q ? `No matches for “${q}”` : "Nothing here right now"}
              action={<button onClick={() => navigate("/explore")} className={ghostPill}>Explore by genre</button>}
            >
              Check the spelling, or try fewer words.
            </Notice>
          )
        }
      />
    </div>
  );
}
