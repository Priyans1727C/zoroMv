import { useNavigate, useSearchParams } from "react-router";

import PageHero from "../../shared/components/page/PageHero";
import TitleGrid, { Notice } from "../../shared/components/page/TitleGrid";
import { chip, ghostPill } from "../../shared/components/page/styles";
import FilterBar from "../components/FilterBar";
import { GENRE_OPTIONS, exploreUrl, readFilters, toDiscoverParams } from "../exploreFilters";
import useTitles from "../hooks/useTitles";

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
  const clear = () => update((current) => ({ type: current.type, sort: current.sort }));

  const noun = type === "tv" ? "series" : "movies";
  const genreLabel = GENRE_OPTIONS[type].find((g) => g.value === genre)?.label;

  return (
    <div className="flex flex-col gap-6 pb-10">
      <PageHero title={genreLabel ? `${genreLabel} ${noun}` : `Explore ${noun}`} backdropUrl={backdropUrl}>
        <button onClick={() => setType("movie")} aria-pressed={type === "movie"} className={chip(type === "movie")}>Movies</button>
        <button onClick={() => setType("tv")} aria-pressed={type === "tv"} className={chip(type === "tv")}>Series</button>
      </PageHero>

      <FilterBar filters={filters} set={set} clear={clear} noun={noun} />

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
