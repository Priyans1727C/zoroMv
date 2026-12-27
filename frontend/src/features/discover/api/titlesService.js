import tmdbApi from "../../../api/axios";

/** One page of any TMDB list endpoint, e.g. "/movie/popular" or "/discover/tv". */
export async function fetchTitlesPage(path, params) {
  const { data } = await tmdbApi.get(path, { params });
  return data;
}
