import { useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";

import { trendingMapper } from "../../shared/mapper/home";
import { fetchTitlesPage } from "../api/titlesService";

const MAX_PAGES = 500; // TMDB rejects pages past this.

/**
 * An endless list of titles from a TMDB endpoint. `mediaType` is only needed when
 * the endpoint returns one type and leaves it out of each result.
 */
export default function useTitles({ path, params, mediaType, enabled = true, staleTime = 60 * 60_000 }) {
  const query = useInfiniteQuery({
    queryKey: ["titles", path, params ?? {}],
    queryFn: ({ pageParam }) => fetchTitlesPage(path, { ...params, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.page < Math.min(last.total_pages, MAX_PAGES) ? last.page + 1 : undefined,
    enabled,
    staleTime,
  });

  const items = useMemo(() => {
    // Popularity shifts between requests, so TMDB can repeat a title on the next page.
    const seen = new Map();
    for (const page of query.data?.pages ?? []) {
      for (const raw of page.results ?? []) {
        const item = trendingMapper(raw, mediaType);
        if (item.type === "movie" || item.type === "tv") seen.set(`${item.type}-${item.id}`, item);
      }
    }
    return [...seen.values()];
  }, [query.data, mediaType]);

  return { query, items, backdropUrl: items.find((item) => item.backdropUrl)?.backdropUrl };
}
