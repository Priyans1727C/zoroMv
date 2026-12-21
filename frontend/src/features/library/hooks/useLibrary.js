/**
 * My List and Favourites (account only).
 *
 * Guests see the same buttons; pressing one sends them to sign in and back.
 * Toggles update the UI immediately and roll back if the request fails.
 */
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import useAuth from "../../auth/hooks/useAuth";
import {
  addToLibrary,
  fetchLibraryPage,
  loadLibraryStatus,
  removeFromLibrary,
} from "../api/libraryService";

const PAGE_SIZE = 20;
const statusKey = (userId, mediaType, id) => ["library", userId, "status", mediaType, String(id)];
const listKey = (userId, list) => ["library", userId, "list", list];

/** Send a guest to sign in, then back to where they were. */
export function useRequireSignIn() {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(
    () => navigate("/login", { state: { from: location.pathname + location.search } }),
    [navigate, location.pathname, location.search],
  );
}

/** One page after another of a list, newest first. */
export function useLibraryList(list, mediaType) {
  const { user, isAuthenticated } = useAuth();
  return useInfiniteQuery({
    queryKey: [...listKey(user?.id, list), mediaType ?? "all"],
    queryFn: ({ pageParam }) => fetchLibraryPage(list, { page: pageParam, limit: PAGE_SIZE, mediaType }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.total_pages ? last.page + 1 : undefined),
    enabled: isAuthenticated,
  });
}

/**
 * Whether a title is in each list, and a toggle for each.
 * `item` needs id + title; posterPath/year/genres/rating are saved as a snapshot.
 */
export function useLibraryToggle(item, mediaType) {
  const { user, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const requireSignIn = useRequireSignIn();
  const id = item?.id;
  const key = statusKey(user?.id, mediaType, id);

  const status = useQuery({
    queryKey: key,
    queryFn: () => loadLibraryStatus(mediaType, id), // batched with other cards on screen
    enabled: isAuthenticated && Boolean(id && mediaType),
    staleTime: 60_000,
  });

  const mutation = useMutation({
    mutationFn: ({ list, add }) =>
      add ? addToLibrary(list, mediaType, item) : removeFromLibrary(list, mediaType, id),
    onMutate: async ({ list, add }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData(key);
      queryClient.setQueryData(key, (old) => ({ watchlist: false, favourites: false, ...old, [list]: add }));
      return { previous };
    },
    onError: (_error, _vars, context) => queryClient.setQueryData(key, context?.previous),
    onSettled: (_data, _error, { list }) => {
      queryClient.invalidateQueries({ queryKey: key });
      queryClient.invalidateQueries({ queryKey: listKey(user?.id, list) });
    },
  });

  const toggle = useCallback(
    (list) => {
      if (!isAuthenticated) return requireSignIn();
      const current = queryClient.getQueryData(key)?.[list] ?? false;
      mutation.mutate({ list, add: !current });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAuthenticated, requireSignIn, queryClient, mutation.mutate, user?.id, mediaType, id],
  );

  return {
    inWatchlist: Boolean(status.data?.watchlist),
    inFavourites: Boolean(status.data?.favourites),
    isReady: !isAuthenticated || status.isSuccess,
    isSaving: mutation.isPending,
    error: mutation.error,
    toggle,
  };
}

/** Remove from a list page (no status lookup needed). */
export function useLibraryRemove(list) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ mediaType, id }) => removeFromLibrary(list, mediaType, id),
    onSuccess: (_data, { mediaType, id }) => {
      queryClient.invalidateQueries({ queryKey: listKey(user?.id, list) });
      queryClient.invalidateQueries({ queryKey: statusKey(user?.id, mediaType, id) });
    },
  });
}
