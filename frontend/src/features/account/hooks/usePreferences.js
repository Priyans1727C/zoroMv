import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import useAuth from "../../auth/hooks/useAuth";
import { fetchPreferences, updatePreferences } from "../api/accountService";

/**
 * Player and UI settings. Guests keep them in this browser; signed-in users keep
 * them on their account. On sign-in, whatever a guest changed here is copied to
 * the account once and the local copy is cleared (see usePreferencesSync).
 */
export const DEFAULT_PREFERENCES = {
  language: "en-US",
  autoplay_next_episode: true,
  preferred_audio: "sub",
  default_server: null,
};

const LOCAL_KEY = "zoromv_preferences";
const listeners = new Set();

function readLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

let localSnapshot = readLocal();

function writeLocal(next) {
  localSnapshot = next;
  if (Object.keys(next).length) localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
  else localStorage.removeItem(LOCAL_KEY);
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const preferencesKey = (userId) => ["preferences", userId];

export default function usePreferences() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const local = useSyncExternalStore(subscribe, () => localSnapshot);

  const query = useQuery({
    queryKey: preferencesKey(user?.id),
    queryFn: fetchPreferences,
    enabled: isAuthenticated,
    staleTime: 5 * 60_000,
  });

  const mutation = useMutation({
    mutationFn: updatePreferences,
    onSuccess: (saved) => {
      queryClient.setQueryData(preferencesKey(user?.id), saved);
      // The server orders playback sources by the default server.
      queryClient.invalidateQueries({ queryKey: ["streaming"] });
    },
  });

  const preferences = isAuthenticated
    ? { ...DEFAULT_PREFERENCES, ...query.data }
    : { ...DEFAULT_PREFERENCES, ...local };

  const { mutateAsync } = mutation;
  const update = useCallback(
    async (changes) => {
      if (isAuthenticated) return mutateAsync(changes);
      writeLocal({ ...localSnapshot, ...changes });
      return { ...DEFAULT_PREFERENCES, ...localSnapshot };
    },
    [isAuthenticated, mutateAsync],
  );

  return {
    preferences,
    update,
    isLoading: authLoading || (isAuthenticated && query.isLoading),
    isSaving: mutation.isPending,
    error: query.error ?? mutation.error,
    isAccount: isAuthenticated,
  };
}

/** Copy settings a guest changed on this device to the account after sign-in. */
export function usePreferencesSync() {
  const { user, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const syncedFor = useRef(null);

  useEffect(() => {
    if (!isAuthenticated || syncedFor.current === user.id) return;
    syncedFor.current = user.id;
    const local = readLocal();
    if (!Object.keys(local).length) return;

    updatePreferences(local)
      .then((saved) => {
        writeLocal({});
        queryClient.setQueryData(preferencesKey(user.id), saved);
      })
      .catch((error) => {
        // A bad value (e.g. a server that no longer exists) would fail forever: drop it.
        if (error.response?.status === 422 || error.response?.status === 400) writeLocal({});
        else syncedFor.current = null;
        console.warn("Settings sync failed", error);
      });
  }, [isAuthenticated, user?.id, queryClient]);
}
