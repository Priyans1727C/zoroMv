import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";

import useAuth from "../../auth/hooks/useAuth";
import { importHistory } from "../api/historyService";
import { clearLocalHistory, getLocalHistory, historyQueryKey } from "./usePlayer";

/**
 * After sign-in (or a restored session), merge whatever this device watched as a
 * guest into the account, then clear the local copy. The backend keeps the newer
 * watch per title, so running it twice is harmless.
 */
export default function useHistorySync() {
  const { user, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const syncedFor = useRef(null);

  useEffect(() => {
    if (!isAuthenticated || syncedFor.current === user.id) return;
    syncedFor.current = user.id;

    const local = getLocalHistory();
    if (!local.length) return;

    importHistory(local)
      .then((result) => {
        if (result.invalid.length) {
          console.warn("Some watch history entries couldn't be imported", result.invalid);
        }
        clearLocalHistory();
        queryClient.invalidateQueries({ queryKey: historyQueryKey(user.id) });
      })
      .catch((error) => {
        // Keep the local list and try again on the next sign-in or page load.
        syncedFor.current = null;
        console.warn("Watch history import failed", error);
      });
  }, [isAuthenticated, user?.id, queryClient]);
}
