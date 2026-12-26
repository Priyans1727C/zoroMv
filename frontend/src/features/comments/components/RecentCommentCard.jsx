import { Link } from "react-router";
import { motion } from "framer-motion";
import { Film, MessageSquare, ThumbsUp } from "lucide-react";

import Avatar from "../../../layouts/components/Avatar";
import { useFetchById } from "../../home/hooks/useHome";

/** A comment shown away from its title (Home and Community), with the poster it is about. */
export default function RecentCommentCard({ comment, className = "" }) {
  const { data: title } = useFetchById(comment.mediaType, String(comment.tmdbId));
  const name = title?.title ?? comment.title ?? (comment.mediaType === "tv" ? "A series" : "A movie");

  return (
    <motion.article
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className={`glass-panel flex gap-4 rounded-3xl p-4 sm:gap-5 sm:p-5 ${className}`}
    >
      <Link
        to={`/find/${comment.mediaType}/${comment.tmdbId}`}
        aria-label={name}
        className="grid aspect-[2/3] w-20 shrink-0 place-items-center self-start overflow-hidden rounded-xl bg-surface-2 outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-24"
      >
        {title?.posterUrl ? (
          <img src={title.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 hover:scale-105" />
        ) : (
          <Film className="h-6 w-6 text-white/20" />
        )}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col">
        <Link to={`/find/${comment.mediaType}/${comment.tmdbId}`} className="truncate text-base font-bold hover:text-primary">{name}</Link>
        <p className="mt-2 line-clamp-4 whitespace-pre-line text-sm leading-relaxed text-foreground/80 [overflow-wrap:anywhere]">{comment.spoiler ? <span className="text-muted-foreground">This comment has spoilers. Read it on the title's page.</span> : comment.text}</p>
        <div className="mt-auto flex items-center gap-2 pt-4 text-xs text-muted-foreground">
          <Avatar user={{ display_name: comment.name, avatar_url: comment.avatarUrl }} className="h-6 w-6 shrink-0 text-[10px]" />
          <span className="truncate font-medium text-foreground/80">{comment.name}</span>
          <span className="shrink-0">{comment.time}</span>
          <span className="ml-auto flex shrink-0 items-center gap-3">
            <span className="flex items-center gap-1" aria-label={`${comment.likes} likes`}><ThumbsUp className="h-3.5 w-3.5" /> {comment.likes}</span>
            <span className="flex items-center gap-1" aria-label={`${comment.replyCount} replies`}><MessageSquare className="h-3.5 w-3.5" /> {comment.replyCount}</span>
          </span>
        </div>
      </div>
    </motion.article>
  );
}
