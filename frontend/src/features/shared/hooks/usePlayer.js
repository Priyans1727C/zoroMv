/**
 * Continue watching.
 *
 * Guests: kept in localStorage (max 50 titles), exactly as before.
 * Signed in: stored on the account through /me/history, so it follows the user
 * across devices. A guest's local list is imported once after sign-in
 * (see useHistorySync) and then cleared from this device.
 */
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import useAuth from "../../auth/hooks/useAuth";
import { tmdbImage, posterPathFromUrl } from "../../../api/images";
import { clearHistory, fetchHistory, recordHistory, removeHistory } from "../api/historyService";

const STORAGE_KEY = "continue_watching";
const CHANGE_EVENT = "zoromv:continue-watching";
const MAX_ITEMS = 50;
const EMPTY = [];

/* ── localStorage store (guests) ── */

let cachedRaw;
let cachedItems = EMPTY;

function readLocal() {
  if (typeof window === "undefined") return EMPTY;
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === cachedRaw) return cachedItems; // stable snapshot for useSyncExternalStore
  cachedRaw = raw;
  try {
    const storage = raw ? JSON.parse(raw) : {};
    cachedItems = Object.values(storage)
      .filter((item) => item && item.id && item.mediaType)
      .map((item) => {
        // Older entries saved full image.tmdb.org URLs; serve them through the backend.
        const posterPath = item.posterPath ?? posterPathFromUrl(item.posterUrl);
        return { ...item, posterPath, posterUrl: tmdbImage(posterPath, "w342") ?? item.posterUrl };
      })
      .sort((a, b) => b.lastWatched - a.lastWatched);
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    cachedRaw = null;
    cachedItems = EMPTY;
  }
  return cachedItems;
}

function writeLocal(items) {
  const entries = items
    .sort((a, b) => b.lastWatched - a.lastWatched)
    .slice(0, MAX_ITEMS)
    .map((item) => [`${item.mediaType}-${item.id}`, item]);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function clearLocalHistory() {
  localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export const getLocalHistory = readLocal;

function subscribe(onChange) {
  const onStorage = (event) => event.key === STORAGE_KEY && onChange();
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage); // other tabs
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export const historyQueryKey = (userId) => ["history", userId];

/* ── hook ── */

export default function useContinueWatching() {
  const { user, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = historyQueryKey(user?.id);

  const localItems = useSyncExternalStore(subscribe, readLocal, () => EMPTY);

  const remote = useQuery({
    queryKey,
    queryFn: () => fetchHistory(),
    enabled: isAuthenticated,
    staleTime: 60_000,
  });

  const items = isAuthenticated ? (remote.data ?? EMPTY) : localItems;

  const putToCache = useCallback(
    (updater) => queryClient.setQueryData(queryKey, (old = []) => updater(old)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryClient, user?.id],
  );

  const recordMutation = useMutation({
    mutationFn: recordHistory,
    onSuccess: (saved) =>
      putToCache((old) => [saved, ...old.filter((i) => !(i.id === saved.id && i.mediaType === saved.mediaType))]),
  });

  const save = useCallback(
    (item) => {
      if (isAuthenticated) {
        recordMutation.mutate(item);
        return;
      }
      const current = readLocal().filter((i) => !(i.id === item.id && i.mediaType === item.mediaType));
      const previous = readLocal().find((i) => i.id === item.id && i.mediaType === item.mediaType);
      writeLocal([{ ...previous, ...item, lastWatched: Date.now() }, ...current]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAuthenticated, recordMutation.mutate],
  );

  const remove = useCallback(
    async (id, mediaType) => {
      if (isAuthenticated) {
        await removeHistory(mediaType, id);
        putToCache((old) => old.filter((i) => !(i.id === id && i.mediaType === mediaType)));
        return;
      }
      writeLocal(readLocal().filter((i) => !(i.id === id && i.mediaType === mediaType)));
    },
    [isAuthenticated, putToCache],
  );

  const clear = useCallback(async () => {
    if (isAuthenticated) {
      await clearHistory();
      putToCache(() => []);
      return;
    }
    clearLocalHistory();
  }, [isAuthenticated, putToCache]);

  const getById = useCallback(
    (id, mediaType) => items.find((i) => String(i.id) === String(id) && i.mediaType === mediaType) ?? null,
    [items],
  );

  return useMemo(
    () => ({
      items,
      isLoading: isAuthenticated ? remote.isLoading : false,
      save,
      remove,
      clear,
      getById,
      // Kept for older call sites.
      getSorted: () => items,
      getAll: () => Object.fromEntries(items.map((i) => [`${i.mediaType}-${i.id}`, i])),
    }),
    [items, isAuthenticated, remote.isLoading, save, remove, clear, getById],
  );
}
