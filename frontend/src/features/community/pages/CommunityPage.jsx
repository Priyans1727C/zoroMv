import { useState } from "react";
import { Link } from "react-router";
import { RotateCw } from "lucide-react";

import { useRecentComments } from "../../comments/hooks/useComments";
import { apiErrorMessage } from "../../../api/client";
import RecentCommentCard from "../../comments/components/RecentCommentCard";
import { Skeleton } from "../../shared/components/LazyLoading";
import PageHero from "../../shared/components/page/PageHero";
import useAmbientBackdrop from "../../shared/hooks/useAmbientBackdrop";
import { Notice } from "../../shared/components/page/TitleGrid";
import { chip, ghostPill, primaryPill } from "../../shared/components/page/styles";

const SORTS = [
  { value: "newest", label: "Newest" },
  { value: "top", label: "Top this month" },
];

/** /community: recent comments across every title. */
export default function CommunityPage() {
  const [sort, setSort] = useState("newest");
  const { data: comments = [], isPending, isError, error, refetch } = useRecentComments(sort);
  const backdropUrl = useAmbientBackdrop(4);

  return (
    <div className="flex flex-col gap-6 pb-10">
      <PageHero title="Community" description="What people are saying about the movies and series they watched." backdropUrl={backdropUrl} />

      <div className="flex gap-2" role="group" aria-label="Sort">
        {SORTS.map((option) => (
          <button key={option.value} onClick={() => setSort(option.value)} aria-pressed={sort === option.value} className={chip(sort === option.value)}>
            {option.label}
          </button>
        ))}
      </div>

      {isPending ? (
        <div className="grid gap-4 xl:grid-cols-2" aria-hidden>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-44" rounded="rounded-3xl" />)}
        </div>
      ) : isError ? (
        <Notice title="Couldn't load comments" action={<button onClick={() => refetch()} className={ghostPill}><RotateCw className="h-4 w-4" /> Try again</button>}>
          {apiErrorMessage(error)}
        </Notice>
      ) : comments.length === 0 ? (
        <Notice title="No comments yet" action={<Link to="/explore" className={primaryPill}>Explore titles</Link>}>
          Watch something and be the first to comment.
        </Notice>
      ) : (
        <div className={`grid gap-4 ${comments.length > 1 ? "xl:grid-cols-2" : ""}`}>
          {comments.map((comment) => <RecentCommentCard key={comment.id} comment={comment} />)}
        </div>
      )}
    </div>
  );
}
