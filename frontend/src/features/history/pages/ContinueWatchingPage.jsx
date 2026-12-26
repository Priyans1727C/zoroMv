import { Link } from "react-router";

import { ContinueCard } from "../../shared/components/MediaCards";
import PageHero from "../../shared/components/page/PageHero";
import { GridSkeleton, Notice } from "../../shared/components/page/TitleGrid";
import { primaryPill } from "../../shared/components/page/styles";
import useAmbientBackdrop from "../../shared/hooks/useAmbientBackdrop";
import useContinueWatching from "../../shared/hooks/usePlayer";

/** /continue-watching: everything behind "See all" on Home's Continue Watching row. */
export default function ContinueWatchingPage() {
  const { items, isLoading } = useContinueWatching();
  const backdropUrl = useAmbientBackdrop(5);

  return (
    <div className="flex flex-col gap-6 pb-10">
      <PageHero title="Continue watching" description="Pick up where you left off." backdropUrl={backdropUrl} />
      {isLoading ? (
        <GridSkeleton />
      ) : items.length ? (
        <div className="grid grid-cols-1 gap-x-5 gap-y-7 min-[480px]:grid-cols-2 xl:grid-cols-3 [&>*]:w-full">
          {items.map((item) => <ContinueCard key={`${item.mediaType}-${item.id}`} item={item} />)}
        </div>
      ) : (
        <Notice title="Nothing here yet" action={<Link to="/explore" className={primaryPill}>Explore titles</Link>}>
          Titles you start watching show up here.
        </Notice>
      )}
    </div>
  );
}
