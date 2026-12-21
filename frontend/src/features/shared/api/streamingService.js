import api from "../../../api/client";

/** Enabled embed providers in display order ({key, name, category, latency_ms}). */
export async function fetchServers() {
  const { data } = await api.get("/streaming/servers");
  return data;
}

/** Playback URLs from every enabled server, for a movie or one TV episode. */
export async function fetchSources({ mediaType, id, season, episode }) {
  const params = mediaType === "tv" ? { season, episode } : undefined;
  const { data } = await api.get(`/streaming/sources/${mediaType}/${id}`, { params });
  return data.sources;
}
