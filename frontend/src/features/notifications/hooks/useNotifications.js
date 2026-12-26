import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import useAuth from "../../auth/hooks/useAuth";
import { fetchNotifications, markNotificationsRead } from "../api/notificationService";

export const isUnread = (item, readAt) => !readAt || Date.parse(item.created_at) > Date.parse(readAt);

/** The visitor's notifications. Looks for new ones every two minutes while the tab is visible. */
export default function useNotifications() {
  const { user, isLoading } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  const query = useQuery({
    queryKey: ["notifications", userId],
    queryFn: () => fetchNotifications(!userId),
    enabled: !isLoading,
    staleTime: 60_000,
    refetchInterval: 120_000,
    refetchOnWindowFocus: true,
  });

  const markAllRead = useCallback(() => {
    const queryKey = ["notifications", userId];
    const data = queryClient.getQueryData(queryKey);
    const newest = data?.items[0];
    if (!newest || !isUnread(newest, data.read_at)) return;
    queryClient.setQueryData(queryKey, { ...data, read_at: newest.created_at });
    // If it fails they show as new again on the next visit.
    markNotificationsRead(!userId, newest.created_at).catch(() => {});
  }, [queryClient, userId]);

  const items = query.data?.items ?? [];
  const readAt = query.data?.read_at ?? null;
  return {
    query,
    items,
    readAt,
    unreadCount: items.filter((item) => isUnread(item, readAt)).length,
    markAllRead,
  };
}
