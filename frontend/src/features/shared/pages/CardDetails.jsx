import { Link, useParams } from "react-router";

import { useFetchById, useFetchCasts, useFetchTrailer, useRecommendations } from "../../home/hooks/useHome";
import CardRail from "../components/CardRail";
import { CommentsSection } from "../components/CommentSection";
import { CastSection, DetailInfoSections, HeroSection } from "../components/DetailSectionCard";
import { HeroSkeleton, Skeleton } from "../components/LazyLoading";
import { Notice } from "../components/page/TitleGrid";
import { ghostPill, primaryPill } from "../components/page/styles";
import usePageTitle from "../hooks/usePageTitle";

/** /find/:mediaType/:slug. The slug ends in the TMDB id. */
export default function MovieDetails() {
  const { mediaType, slug } = useParams();
  const id = slug.slice(slug.lastIndexOf("-") + 1);
  const { data, isError, refetch } = useFetchById(mediaType, id);
  const { data: casts } = useFetchCasts(mediaType, id);
  const { data: trailer } = useFetchTrailer(mediaType, id);
  const { data: similar } = useRecommendations(mediaType, id);
  usePageTitle(data?.title);

  if (isError && !data) {
    return (
      <Notice
        title="Couldn't open this title"
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <button onClick={() => refetch()} className={primaryPill}>Try again</button>
            <Link to="/" className={ghostPill}>Go to Home</Link>
          </div>
        }
      >
        It may have been removed, or the server isn't answering.
      </Notice>
    );
  }
  if (!data) {
    return (
      <div className="flex flex-col gap-5 pb-10 sm:gap-6" role="status" aria-label="Loading">
        <HeroSkeleton />
        <div className="grid gap-5 sm:gap-6 lg:grid-cols-3">
          <Skeleton className="h-64 lg:col-span-2" rounded="rounded-3xl" />
          <Skeleton className="h-64" rounded="rounded-3xl" />
        </div>
      </div>
    );
  }

  return (
    // Keyed by title: moving to another one resets the trailer and scroll positions.
    <div key={`${mediaType}-${id}`} className="flex flex-col gap-5 pb-10 sm:gap-6">
      <HeroSection slide={data} trailer={trailer} />
      <DetailInfoSections slide={data} />
      {casts?.length > 0 && <CastSection casts={casts.slice(0, 20)} />}
      {similar?.length > 0 && (
        <div className="py-3 sm:py-5">
          <CardRail title="More Like This" items={similar} cardVariant="poster" />
        </div>
      )}
      <CommentsSection mediaType={mediaType} tmdbId={id} title={data.title} />
    </div>
  );
}
