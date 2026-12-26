import { Clapperboard, Clock, Star, TrendingUp, Trophy, Tv } from "lucide-react";

import CardRail from "../shared/components/CardRail";
import CommunitySection from "../shared/components/CommunitySection";
import { HeroSkeleton, Skeleton } from "../shared/components/LazyLoading";
import { Notice } from "../shared/components/page/TitleGrid";
import { primaryPill } from "../shared/components/page/styles";
import useContinueWatching from "../shared/hooks/usePlayer";
import HeroCarousel from "./components/HeroCarousel";
import { useMoviesHome, useSeriesHome, useTrendingHome } from "./hooks/useHome";

/** A row that keeps its place while loading, so the page doesn't jump. */
function QueryRail({ query, items = query.data, ...props }) {
  if (query.isPending) {
    return (
      <div aria-hidden>
        <Skeleton className="mb-5 h-8 w-52" rounded="rounded-full" />
        <div className="flex gap-5 overflow-hidden">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="aspect-[2/3] w-[150px] shrink-0 sm:w-[180px] lg:w-[208px]" rounded="rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }
  return items?.length ? <CardRail items={items} {...props} /> : null;
}

export default function Home() {
  const { items: continueItems } = useContinueWatching();
  const trendingMovies = useTrendingHome("movie");
  const trendingSeries = useTrendingHome("tv");
  const popularMovies = useMoviesHome("popular");
  const topMovies = useMoviesHome("top_rated");
  const popularSeries = useSeriesHome("popular");
  const topSeries = useSeriesHome("top_rated");
  const slides = trendingMovies.data?.filter((item) => item.backdropUrl).slice(0, 8) ?? [];

  if (trendingMovies.isError && !slides.length) {
    return (
      <Notice
        title="Couldn't load titles"
        action={<button onClick={() => window.location.reload()} className={primaryPill}>Try again</button>}
      >
        The server isn't answering right now.
      </Notice>
    );
  }

  return (
    <div className="flex flex-col gap-9 pb-10 sm:gap-12">
      {slides.length ? <HeroCarousel slides={slides} /> : <HeroSkeleton />}
      {continueItems.length > 0 && (
        <CardRail title="Continue Watching" icon={Clock} items={continueItems.slice(0, 12)} cardVariant="continue" seeAllHref="/continue-watching" />
      )}
      <QueryRail query={trendingMovies} items={trendingMovies.data?.slice(0, 10)} title="Top 10 Movies Today" icon={Trophy} cardVariant="numbered" seeAllHref="/browse/trending" />
      <QueryRail query={trendingSeries} title="Trending Series" icon={TrendingUp} cardVariant="poster" seeAllHref="/browse/trending" />
      <QueryRail query={popularMovies} title="Popular Movies" icon={Clapperboard} cardVariant="poster" seeAllHref="/browse/popular_movies" />
      <QueryRail query={popularSeries} title="Popular Series" icon={Tv} cardVariant="poster" seeAllHref="/browse/popular_series" />
      <QueryRail query={topMovies} title="Top Rated Movies" icon={Star} cardVariant="poster" seeAllHref="/browse/top_rated_movies" />
      <QueryRail query={topSeries} title="Top Rated Series" icon={Star} cardVariant="poster" seeAllHref="/browse/top_rated_series" />
      <CommunitySection />
    </div>
  );
}
