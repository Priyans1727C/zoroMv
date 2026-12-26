import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Search } from "lucide-react";

import useTitles from "../../discover/hooks/useTitles";
import PageHero from "../components/page/PageHero";
import useAmbientBackdrop from "../hooks/useAmbientBackdrop";
import TitleGrid, { Notice } from "../components/page/TitleGrid";
import { chip, field, ghostPill } from "../components/page/styles";

const TYPES = [
  { value: "", label: "All", path: "/search/multi" },
  { value: "movie", label: "Movies", path: "/search/movie" },
  { value: "tv", label: "Series", path: "/search/tv" },
];

const searchUrl = (q, type) => `/search?${new URLSearchParams({ q, ...(type && { type }) })}`;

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
        if (value.trim()) navigate(searchUrl(value.trim(), type));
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

/** /search?q=&type=: results, or trending titles before anything is typed. */
export default function SearchPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const q = (searchParams.get("q") ?? "").trim();
  const active = TYPES.find((t) => t.value === searchParams.get("type")) ?? TYPES[0];
  const ambient = useAmbientBackdrop(2);

  const { query, items, backdropUrl } = useTitles(
    q
      ? { path: active.path, params: { query: q }, mediaType: active.value || undefined, staleTime: 5 * 60_000 }
      : { path: "/trending/all/week" },
  );

  return (
    <div className="flex flex-col gap-6 pb-10">
      <PageHero
        title={q ? `Results for “${q}”` : "Search"}
        description={q ? undefined : "Find a movie or series by its title."}
        backdropUrl={backdropUrl ?? (query.isPending ? undefined : ambient)}
      />
      <SearchBox key={q} initial={q} type={active.value} />

      {q ? (
        <div className="flex gap-2" role="group" aria-label="Type">
          {TYPES.map((type) => (
            <button
              key={type.label}
              onClick={() => navigate(searchUrl(q, type.value), { replace: true })}
              aria-pressed={type === active}
              className={chip(type === active)}
            >
              {type.label}
            </button>
          ))}
        </div>
      ) : (
        <h2 className="text-lg font-bold tracking-tight sm:text-xl lg:text-2xl">Trending this week</h2>
      )}

      <TitleGrid
        query={query}
        items={items}
        empty={
          <Notice
            title={`No matches for “${q}”`}
            action={<button onClick={() => navigate("/explore")} className={ghostPill}>Explore by genre</button>}
          >
            Check the spelling, or try fewer words.
          </Notice>
        }
      />
    </div>
  );
}
