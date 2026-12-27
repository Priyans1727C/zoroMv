import { useMemo, useState } from "react";

import { tmdbSrcSet } from "../../../api/images";
import { useMoviesHome, useSeriesHome, useTrendingHome } from "../../home/hooks/useHome";

const COLUMNS = 7;
const PER_COLUMN = 5;
const SECONDS = [80, 104, 92, 116, 84, 108, 96];

function Poster({ src }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className="mb-3 aspect-[2/3] overflow-hidden rounded-xl bg-surface-2 sm:mb-5 sm:rounded-2xl">
      {src && (
        <img
          srcSet={tmdbSrcSet(src, [185, 342])}
          sizes="(max-width: 1024px) 24vw, 20vw"
          src={src}
          fetchPriority="low"
          alt=""
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          className={`h-full w-full object-cover transition-opacity duration-700 ${loaded ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </div>
  );
}

/**
 * A leaning wall of posters whose columns drift past each other. It uses the lists
 * Home has already loaded, and holds still when the visitor prefers less motion.
 */
export default function PosterWall() {
  const { data: trending, isPending: loadingTrending } = useTrendingHome();
  const { data: series, isPending: loadingSeries } = useSeriesHome("top_rated");
  const { data: classics, isPending: loadingClassics } = useMoviesHome("top_rated");
  // Placing posters list by list would reshuffle the wall, and download posters it then drops.
  const isLoading = loadingTrending || loadingSeries || loadingClassics;

  const columns = useMemo(() => {
    const lists = isLoading ? [] : [trending, series, classics].map((list) => list ?? []);
    const posters = new Set();
    // Alternate between the lists so neighbouring posters differ.
    for (let i = 0; i < 20; i++) for (const list of lists) if (list[i]?.posterUrl) posters.add(list[i].posterUrl);
    const all = [...posters];
    return Array.from({ length: COLUMNS }, (_, c) =>
      Array.from({ length: PER_COLUMN }, (_, r) => (all.length ? all[(r * COLUMNS + c) % all.length] : null)),
    );
  }, [isLoading, trending, series, classics]);

  return (
    <div className="fixed inset-0 overflow-hidden bg-background [perspective:1400px]" aria-hidden>
      <div className="absolute -left-[45%] -top-[22%] flex w-[190%] gap-3 [transform:rotateX(24deg)_rotateY(-8deg)_rotateZ(11deg)] sm:gap-5 lg:-left-[30%] lg:-top-[45%] lg:w-[145%]">
        {columns.map((posters, c) => (
          <div
            key={c}
            className="poster-drift min-w-0 flex-1"
            style={{ animationDuration: `${SECONDS[c]}s`, animationDirection: c % 2 ? "reverse" : "normal" }}
          >
            {/* Twice, so the loop has no seam. */}
            {[...posters, ...posters].map((src, i) => <Poster key={`${i}-${src}`} src={src} />)}
          </div>
        ))}
      </div>
      <div className="absolute inset-0 bg-gradient-to-b from-background/70 via-transparent to-background/80 lg:to-background/40" />
      <div className="absolute inset-0 hidden bg-gradient-to-l from-background via-background/60 via-35% to-transparent to-70% lg:block" />
    </div>
  );
}
