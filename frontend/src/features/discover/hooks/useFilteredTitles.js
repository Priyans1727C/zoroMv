import { useEffect, useMemo, useState } from "react";

import { matchesFilters, sortTitles } from "../exploreFilters";
import useTitles from "./useTitles";

const BATCH = 20; // matches to look for at a time
const MAX_PAGES = 8; // pages to read for them before asking the user

/**
 * useTitles for endpoints that can't filter or sort by themselves. Pages are read until
 * there are enough matches; "load more" looks for the next batch. Sorting covers the pages
 * read so far, so a sorted list always reads the full MAX_PAGES first.
 */
export default function useFilteredTitles(source, filters) {
  const { query, items, backdropUrl } = useTitles(source);
  const { genre, year, rating, lang, sort } = filters;
  const isActive = Boolean(genre || year || rating || lang || sort);

  const key = JSON.stringify([source.path, source.params, genre, year, rating, lang, sort]);
  const [extended, setExtended] = useState(null);
  const isExtended = extended?.key === key;
  const target = isExtended ? extended : { matches: BATCH, pages: MAX_PAGES };

  const matches = useMemo(
    () => sortTitles(items.filter((item) => matchesFilters(item, { genre, year, rating, lang })), sort),
    [items, genre, year, rating, lang, sort],
  );
  const pages = query.data?.pages.length ?? 0;

  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = query;
  const isReading =
    isActive && pages > 0 && hasNextPage && !isFetchNextPageError &&
    pages < target.pages && (Boolean(sort) || matches.length < target.matches);

  useEffect(() => {
    if (isReading && !isFetching) fetchNextPage();
  }, [isReading, isFetching, fetchNextPage]);

  const loadMore = () => {
    if (isActive) setExtended({ key, matches: matches.length + BATCH, pages: pages + MAX_PAGES });
    if (!isActive || isFetchNextPageError) fetchNextPage();
  };

  return {
    items: matches,
    backdropUrl,
    checked: items.length,
    query: {
      isPending: query.isPending || (isReading && !isExtended && (Boolean(sort) || !matches.length)),
      isError: query.isError,
      error: query.error,
      refetch: query.refetch,
      hasNextPage,
      isFetchingNextPage: query.isFetchingNextPage || isReading,
      isFetchNextPageError,
      fetchNextPage: loadMore,
    },
  };
}
