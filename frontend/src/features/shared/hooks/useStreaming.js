import { useMemo } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";

import useAuth from "../../auth/hooks/useAuth";
import usePreferences from "../../account/hooks/usePreferences";
import { fetchServers, fetchSources } from "../api/streamingService";

/** Default server first, then servers in the preferred audio, then the rest (each in priority order). */
function rank(server, { default_server, preferred_audio }) {
  if (server.key === default_server) return 0;
  if (server.category === preferred_audio || server.category === "all") return 1;
  return 2;
}

/**
 * Servers for the player, each with its URL for what is playing:
 * {key, name, category, ms, icon, url}. The user's default server comes first (from the
 * account, or this browser's settings for guests), then those in their preferred audio.
 */
export function useStreamingSources({ mediaType, id, season, episode }) {
  const { user, isLoading: authLoading } = useAuth();
  const userKey = user?.id ?? "guest";
  const isTv = mediaType === "tv";
  const { preferences } = usePreferences();
  const { default_server: defaultServer, preferred_audio: preferredAudio } = preferences;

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
    const list = (sourcesQuery.data ?? []).map((source) => ({
      key: source.server,
      name: source.name,
      category: source.category,
      url: source.url,
      ms: latency[source.server] ?? null,
      icon: Sparkles,
    }));
    const prefs = { default_server: defaultServer, preferred_audio: preferredAudio };
    return list
      .map((server, index) => ({ server, index }))
      .sort((a, b) => rank(a.server, prefs) - rank(b.server, prefs) || a.index - b.index)
      .map(({ server }) => server);
  }, [serversQuery.data, sourcesQuery.data, defaultServer, preferredAudio]);

  return {
    servers,
    preferredAudio,
    isLoading: authLoading || sourcesQuery.isLoading,
    error: sourcesQuery.error,
  };
}
