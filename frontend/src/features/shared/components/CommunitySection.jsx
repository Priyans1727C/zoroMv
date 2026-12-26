import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Eye, EyeOff, MessagesSquare } from "lucide-react";
import { Link } from "react-router";

import RecentCommentCard from "../../comments/components/RecentCommentCard";
import { useRecentComments } from "../../comments/hooks/useComments";
import { Skeleton } from "./LazyLoading";

const TABS = [
  { key: "newest", label: "Newest" },
  { key: "top", label: "Top" },
];
const HIDDEN_KEY = "zoromv_hide_community";
const pill =
  "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/70";
const quiet = "border-white/10 bg-white/5 text-foreground/80 hover:border-primary/40 hover:text-primary";

/** Recent comments from every title, on Home. Hiding it is remembered in this browser. */
export default function CommunitySection() {
  const [sort, setSort] = useState("newest");
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDDEN_KEY) === "1");
  const { data: comments = [], isPending, isError } = useRecentComments(sort);

  const toggleHidden = () => {
    localStorage.setItem(HIDDEN_KEY, hidden ? "0" : "1");
    setHidden(!hidden);
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 40 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-5">
        <div className="flex items-center gap-2.5">
          <div className="grid h-8 w-8 place-items-center rounded-xl bg-primary/10">
            <MessagesSquare className="h-4 w-4 text-primary" />
          </div>
          <h2 className="text-lg font-bold tracking-tight sm:text-xl lg:text-2xl">Community</h2>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={toggleHidden} aria-expanded={!hidden} className={`${pill} ${quiet}`}>
            {hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {hidden ? "Show" : "Hide"}
          </button>
          <Link to="/community" className={`${pill} ${quiet}`}>See all <ArrowRight className="h-3 w-3" /></Link>
        </div>
      </div>

      {!hidden && (
        <div className="glass-panel flex overflow-hidden rounded-3xl">
          <img
            src="/assets/cute.webp"
            alt=""
            loading="lazy"
            className="hidden h-[250px] w-auto shrink-0 self-end pl-4 pt-4 lg:block"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 sm:p-6">
            <div className="flex gap-2" role="group" aria-label="Sort comments">
              {TABS.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setSort(tab.key)}
                  aria-pressed={sort === tab.key}
                  className={`${pill} ${sort === tab.key ? "border-primary bg-primary/10 text-primary" : quiet}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {isPending ? (
              <Skeleton className="h-[176px]" rounded="rounded-3xl" />
            ) : isError || !comments.length ? (
              <p className="grid min-h-[140px] place-items-center text-center text-sm text-muted-foreground">
                {isError ? "Couldn't load comments." : "No comments yet. Open any title to write the first one."}
              </p>
            ) : (
              <div className="scroll-hide flex snap-x gap-4 overflow-x-auto" data-testid="community-feed">
                {comments.map((comment) => (
                  <RecentCommentCard
                    key={comment.id}
                    comment={comment}
                    className="min-w-[270px] flex-1 snap-start sm:min-w-[360px]"
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </motion.section>
  );
}
