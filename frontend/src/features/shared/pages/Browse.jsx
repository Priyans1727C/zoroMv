import { Link, Navigate, useParams, useSearchParams } from "react-router";

import useTitles from "../../discover/hooks/useTitles";
import PageHero from "../components/page/PageHero";
import TitleGrid, { Notice } from "../components/page/TitleGrid";
import { chip } from "../components/page/styles";

const LISTS = {
  trending: { title: "Trending now", description: "What people are watching this week.", path: "/trending/all/week" },
  popular_movies: { title: "Popular movies", description: "The movies getting the most attention right now.", path: "/movie/popular", mediaType: "movie" },
  top_rated_movies: { title: "Top rated movies", description: "The highest scoring movies of all time.", path: "/movie/top_rated", mediaType: "movie" },
  popular_series: { title: "Popular series", description: "The shows getting the most attention right now.", path: "/tv/popular", mediaType: "tv" },
  top_rated_series: { title: "Top rated series", description: "The highest scoring shows of all time.", path: "/tv/top_rated", mediaType: "tv" },
};

function BrowseList({ category }) {
  const list = LISTS[category];
  const { query, items, backdropUrl } = useTitles({ path: list.path, mediaType: list.mediaType });

  return (
    <div className="flex flex-col gap-6 pb-10">
      <PageHero title={list.title} description={list.description} backdropUrl={backdropUrl} />
      <nav aria-label="Lists" className="scroll-hide -mx-3 flex gap-2 overflow-x-auto px-3 py-0.5 sm:-mx-4 sm:px-4 lg:mx-0 lg:px-0">
        {Object.entries(LISTS).map(([key, { title }]) => (
          <Link key={key} to={`/browse/${key}`} replace aria-current={key === category ? "page" : undefined} className={chip(key === category)}>
            {title}
          </Link>
        ))}
        <Link to="/explore" className={chip(false)}>By genre</Link>
      </nav>
      <TitleGrid query={query} items={items} empty={<Notice title="Nothing here right now" />} />
    </div>
  );
}

/** /browse/:category: the lists behind "See all" on Home. */
export default function Browse() {
  const { category } = useParams();
  const [searchParams] = useSearchParams();

  // The search boxes in the header link here.
  if (category === "search_all") {
    return <Navigate to={`/search?q=${encodeURIComponent(searchParams.get("search_query") ?? "")}`} replace />;
  }
  if (!Object.hasOwn(LISTS, category)) return <Navigate to="/browse/trending" replace />;
  return <BrowseList category={category} />;
}
