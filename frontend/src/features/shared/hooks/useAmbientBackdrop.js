import { useTrendingHome } from "../../home/hooks/useHome";

/** A trending backdrop for pages that have no artwork of their own. */
export default function useAmbientBackdrop(index = 0) {
  const { data } = useTrendingHome();
  const backdrops = (data ?? []).filter((item) => item.backdropUrl);
  return backdrops.length ? backdrops[index % backdrops.length].backdropUrl : null;
}
