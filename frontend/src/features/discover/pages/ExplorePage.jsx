import { useNavigate, useSearchParams } from "react-router";
import { ChevronDown, X } from "lucide-react";

import PageHero from "../../shared/components/page/PageHero";
import TitleGrid, { Notice } from "../../shared/components/page/TitleGrid";
import { chip, ghostPill } from "../../shared/components/page/styles";
import { FILTERS, GENRE_OPTIONS, exploreUrl, readFilters, toDiscoverParams } from "../exploreFilters";
import useTitles from "../hooks/useTitles";

/** A pill around a native select, so phones show their own picker. */
function SelectPill({ label, value, options, onChange }) {
  return (
    <label className="relative shrink-0">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${chip(Boolean(value))} appearance-none bg-surface pr-9 [color-scheme:dark]`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
    </label>
  );
}

/** /explore: movies or series by genre, year, rating and language. Filters live in the URL. */
export default function ExplorePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const filters = readFilters(searchParams);
  const { type, genre } = filters;

  const { query, items, backdropUrl } = useTitles({
    path: `/discover/${type}`,
    params: toDiscoverParams(filters),
    mediaType: type,
  });

  // Start from the live URL: after quick clicks, this render's filters can be out of date.
  const update = (change) => {
    const current = readFilters(new URLSearchParams(window.location.search));
    navigate(exploreUrl(change(current)), { replace: true });
  };
  const set = (changes) => update((current) => ({ ...current, ...changes }));
  const setType = (next) =>
    update((current) => ({
      ...current,
      type: next,
      genre: GENRE_OPTIONS[next].some((g) => g.value === current.genre) ? current.genre : "",
    }));
  const clear = () => update((current) => ({ type: current.type }));

  const noun = type === "tv" ? "series" : "movies";
  const genreLabel = GENRE_OPTIONS[type].find((g) => g.value === genre)?.label;
  const hasFilters = Boolean(genre || FILTERS.some(({ key }) => filters[key]));

  return (
    <div className="flex flex-col gap-6 pb-10">
      <PageHero title={genreLabel ? `${genreLabel} ${noun}` : `Explore ${noun}`} backdropUrl={backdropUrl}>
        <button onClick={() => setType("movie")} aria-pressed={type === "movie"} className={chip(type === "movie")}>Movies</button>
        <button onClick={() => setType("tv")} aria-pressed={type === "tv"} className={chip(type === "tv")}>Series</button>
      </PageHero>

      <div className="space-y-3">
        <div className="scroll-hide -mx-3 flex gap-2 overflow-x-auto px-3 py-0.5 sm:-mx-4 sm:px-4 lg:mx-0 lg:flex-wrap lg:px-0" role="group" aria-label="Genre">
          {GENRE_OPTIONS[type].map((option) => (
            <button
              key={option.value}
              onClick={() => set({ genre: genre === option.value ? "" : option.value })}
              aria-pressed={genre === option.value}
              className={chip(genre === option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="scroll-hide -mx-3 flex gap-2 overflow-x-auto px-3 py-0.5 sm:-mx-4 sm:px-4 lg:mx-0 lg:px-0">
          {FILTERS.map(({ key, label, options }) => (
            <SelectPill key={key} label={label} value={filters[key]} options={options} onChange={(value) => set({ [key]: value })} />
          ))}
          {hasFilters && (
            <button onClick={clear} className={`${chip(false)} border-transparent bg-transparent`}>
              <X className="h-4 w-4" /> Clear
            </button>
          )}
        </div>
      </div>

      <TitleGrid
        query={query}
        items={items}
        empty={
          <Notice title={`No ${noun} match these filters`} action={<button onClick={clear} className={ghostPill}>Clear filters</button>} />
        }
      />
    </div>
  );
}
