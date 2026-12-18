import { useMemo } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";

import useAuth from "../../auth/hooks/useAuth";
import { fetchServers, fetchSources } from "../api/streamingService";

/**
 * Servers for the player, each with its URL for what is playing:
 * {key, name, category, ms, icon, url}. A signed-in user's preferred server comes first.
 */
export function useStreamingSources({ mediaType, id, season, episode }) {
  const { user, isLoading: authLoading } = useAuth();
  const userKey = user?.id ?? "guest";
  const isTv = mediaType === "tv";

  const serversQuery = useQuery({
    queryKey: ["streaming", "servers", userKey],
    queryFn: fetchServers,
    staleTime: 5 * 60_000,
    enabled: !authLoading,
  });

  const sourcesQuery = useQuery({
    queryKey: ["streaming", "sources", userKey, mediaType, String(id), isTv ? season : null, isTv ? episode : null],
    queryFn: () => fetchSources({ mediaType, id, season, episode }),
    enabled: !authLoading && Boolean(id) && (mediaType === "movie" || isTv),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });

  const servers = useMemo(() => {
    const latency = Object.fromEntries((serversQuery.data ?? []).map((s) => [s.key, s.latency_ms]));
    return (sourcesQuery.data ?? []).map((source) => ({
      key: source.server,
      name: source.name,
      category: source.category,
      url: source.url,
      ms: latency[source.server] ?? null,
      icon: Sparkles,
    }));
  }, [serversQuery.data, sourcesQuery.data]);

  return {
    servers,
    isLoading: authLoading || sourcesQuery.isLoading,
    error: sourcesQuery.error,
  };
}
