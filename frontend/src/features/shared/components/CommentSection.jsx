import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { fade, EASE } from "./PlayerSections";

import { nameOf } from "../../account/profile";
import useAuth from "../../auth/hooks/useAuth";
import { useRequireSignIn } from "../../library/hooks/useLibrary";
import { useCommentActions, useComments, useReplies } from "../../comments/hooks/useComments";
import { REPORT_REASONS } from "../../comments/api/commentService";
import { apiErrorMessage } from "../../../api/client";

/*
   Comments for one title, from the API.
   Everyone can read. Posting, replying and liking need an account: guests see
   a "Sign in to comment" box and are sent to sign in when they press Like/Reply.
*/

const MAX_LENGTH = 2000;

/* ─── helpers ────────────────────────────────────────────────────── */
function getInitials(name = "?") {
  return name
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";
}

const COLORS = [
  "from-primary/60 to-primary/30",
  "from-violet-500/60 to-violet-500/30",
  "from-amber-500/60 to-amber-500/30",
  "from-rose-500/60 to-rose-500/30",
  "from-sky-500/60 to-sky-500/30",
];
function avatarColor(name = "") {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return COLORS[Math.abs(h) % COLORS.length];
}

/* ─── small inline icons ─────────────────────────────────────────── */
const IconThumb = ({ filled }) => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 9V5a3 3 0 00-3-3l-4 9v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3H14z" />
    <path d="M7 22H4a2 2 0 01-2-2v-7a2 2 0 012-2h3" />
  </svg>
);
const IconChevron = ({ open }) => (
  <motion.svg
    width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
    strokeLinecap="round" strokeLinejoin="round"
    animate={{ rotate: open ? 180 : 0 }}
    transition={{ duration: 0.25, ease: EASE }}
  >
    <polyline points="6 9 12 15 18 9" />
  </motion.svg>
);
const IconSend = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
  </svg>
);
const Spinner = ({ size = 12 }) => (
  <svg className="animate-spin" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <path d="M21 12a9 9 0 11-6.219-8.56" />
  </svg>
);

/* ─── Avatar ─────────────────────────────────────────────────────── */
function Avatar({ name, src, size = "md" }) {
  const sz = size === "sm" ? "h-7 w-7 text-[10px]" : "h-9 w-9 text-xs";
  if (src) return <img src={src} alt="" className={`${sz} shrink-0 rounded-full object-cover ring-1 ring-white/10`} />;
  return (
    <div className={`${sz} shrink-0 grid place-items-center rounded-full bg-gradient-to-br ${avatarColor(name)} font-bold text-white ring-1 ring-white/10`}>
      {getInitials(name)}
    </div>
  );
}

/* ─── Like button ────────────────────────────────────────────────── */
function LikeButton({ liked, count, onClick, disabled }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={liked}
      aria-label={liked ? "Unlike" : "Like"}
      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
        liked ? "text-primary" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <IconThumb filled={liked} />
      {count}
    </button>
  );
}

/* ─── Comment text with spoiler cover and edit mode ──────────────── */
function CommentBody({ comment, small, editing, onSaveEdit, onCancelEdit, saving }) {
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState(comment.text);
  const textCls = `${small ? "text-xs sm:text-[13px]" : "text-[13px]"} leading-relaxed break-words [overflow-wrap:anywhere] whitespace-pre-line`;

  if (editing) {
    return (
      <form
        onSubmit={(e) => { e.preventDefault(); if (draft.trim()) onSaveEdit(draft.trim()); }}
        className="flex flex-col gap-2"
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={MAX_LENGTH}
          rows={3}
          className="w-full resize-none rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs leading-relaxed focus:border-primary/30 focus:outline-none sm:text-[13px]"
        />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancelEdit} className="rounded-full px-3 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground">Cancel</button>
          <button type="submit" disabled={saving || !draft.trim()} className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1 text-[11px] font-bold text-primary-foreground disabled:opacity-40">
            {saving && <Spinner size={11} />}Save
          </button>
        </div>
      </form>
    );
  }

  if (comment.isDeleted) return <p className={`${textCls} italic text-muted-foreground/60`}>{comment.text}</p>;

  if (comment.spoiler && !revealed) {
    return (
      <button
        onClick={() => setRevealed(true)}
        className="w-full rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-left text-[11px] font-semibold text-amber-300/90 hover:bg-amber-400/10"
      >
        Spoiler hidden · tap to reveal
      </button>
    );
  }
  return <p className={`${textCls} text-foreground/80`}>{comment.text}</p>;
}

/* ─── Author actions (edit/delete) ───────────────────────────────── */
function OwnerActions({ onEdit, onDelete, busy }) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <span className="inline-flex items-center gap-2 text-[11px] font-semibold">
        <span className="text-muted-foreground">Delete?</span>
        <button onClick={onDelete} disabled={busy} className="text-red-400 hover:text-red-300">Yes</button>
        <button onClick={() => setConfirming(false)} className="text-muted-foreground hover:text-foreground">No</button>
      </span>
    );
  }
  return (
    <>
      <button onClick={onEdit} className="text-[11px] font-semibold text-muted-foreground hover:text-foreground">Edit</button>
      <button onClick={() => setConfirming(true)} className="text-[11px] font-semibold text-muted-foreground hover:text-red-400">Delete</button>
    </>
  );
}

/* ─── Report (others' comments) ──────────────────────────────────── */
function ReportAction({ comment, actions, requireAuth }) {
  const [picking, setPicking] = useState(false);
  if (comment.isMine || comment.isDeleted) return null;
  if (comment.reported) {
    return <span className="text-[11px] font-semibold text-muted-foreground/60">Reported</span>;
  }
  if (picking) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5 text-[11px]" data-testid="report-reasons">
        <span className="text-muted-foreground">Why?</span>
        {REPORT_REASONS.map((reason) => (
          <button
            key={reason.value}
            disabled={actions.report.isPending}
            onClick={() =>
              actions.report.mutate({ id: comment.id, reason: reason.value }, { onSettled: () => setPicking(false) })
            }
            className="rounded-full bg-white/5 px-2 py-0.5 font-semibold text-foreground/80 hover:bg-red-500/15 hover:text-red-300"
          >
            {reason.label}
          </button>
        ))}
        <button onClick={() => setPicking(false)} className="font-semibold text-muted-foreground hover:text-foreground">Cancel</button>
      </span>
    );
  }
  return (
    <button
      onClick={() => requireAuth(() => setPicking(true))}
      className="text-[11px] font-semibold text-muted-foreground/70 transition-colors hover:text-red-400"
    >
      Report
    </button>
  );
}

function Meta({ comment, small }) {
  return (
    <div className={`flex flex-wrap items-baseline gap-x-2 gap-y-0.5 ${small ? "mb-1" : "mb-1.5"}`}>
      <span className={`${small ? "text-[11px]" : "text-xs"} font-bold ${comment.isDeleted ? "text-muted-foreground/60" : ""}`}>{comment.name}</span>
      {comment.isMine && <span className="rounded bg-primary/15 px-1.5 text-[9px] font-bold uppercase text-primary">You</span>}
      <span className="text-[10px] text-muted-foreground/50">{comment.time}{comment.edited ? " · edited" : ""}</span>
    </div>
  );
}

/* ─── Reply row (one level deep) ─────────────────────────────────── */
function ReplyRow({ reply, actions, onLike, onReply, requireAuth }) {
  const [editing, setEditing] = useState(false);
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: EASE }}
      className="flex gap-2.5 py-2.5"
      data-testid="reply"
    >
      <Avatar name={reply.name} src={reply.avatarUrl} size="sm" />
      <div className="flex-1 min-w-0">
        <Meta comment={reply} small />
        <CommentBody
          comment={reply}
          small
          editing={editing}
          saving={actions.edit.isPending}
          onCancelEdit={() => setEditing(false)}
          onSaveEdit={(text) => actions.edit.mutate({ id: reply.id, text }, { onSuccess: () => setEditing(false) })}
        />
        {!editing && (
          <div className="mt-1.5 flex items-center gap-3">
            <LikeButton liked={reply.liked} count={reply.likes} onClick={() => onLike(reply)} />
            <button onClick={() => onReply(reply.username ?? reply.name)} className="text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground">
              Reply
            </button>
            {reply.isMine && (
              <OwnerActions
                busy={actions.remove.isPending}
                onEdit={() => setEditing(true)}
                onDelete={() => actions.remove.mutate({ id: reply.id, parentId: reply.parentId })}
              />
            )}
            <ReportAction comment={reply} actions={actions} requireAuth={requireAuth} />
          </div>
        )}
      </div>
    </motion.div>
  );
}

/* ─── Inline reply composer ──────────────────────────────────────── */
function ReplyComposer({ target, currentUser, onSubmit, onCancel, submitting }) {
  const [text, setText] = useState(target ? `@${target} ` : "");
  const taRef = useRef(null);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (taRef.current) {
      taRef.current.focus();
      const len = taRef.current.value.length;
      taRef.current.setSelectionRange(len, len);
    }
    wrapRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  function resize() {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${ta.scrollHeight}px`;
  }

  const trimmed = text.trim();
  const empty = !trimmed || trimmed === `@${target}`;

  return (
    <motion.form
      ref={wrapRef}
      onSubmit={(e) => { e.preventDefault(); if (!empty) onSubmit(trimmed); }}
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.25, ease: EASE }}
      className="overflow-hidden"
    >
      <div className="flex gap-2.5">
        <Avatar name={currentUser ? nameOf(currentUser) : "You"} src={currentUser?.avatar_url} size="sm" />
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          {target && (
            <span className="text-[10px] font-medium text-muted-foreground/60">
              Replying to <span className="text-primary/80">@{target}</span>
            </span>
          )}
          <textarea
            ref={taRef}
            rows={2}
            value={text}
            maxLength={MAX_LENGTH}
            onChange={(e) => { setText(e.target.value); resize(); }}
            placeholder={target ? `Reply to ${target}…` : "Write a reply…"}
            className="w-full resize-none overflow-hidden rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground/40 focus:border-primary/30 focus:outline-none focus:ring-1 focus:ring-primary/15 transition-colors sm:text-[13px]"
          />
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onCancel} className="rounded-full px-3 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || empty}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 py-1 text-[11px] font-bold text-primary-foreground shadow-sm transition-all duration-200 hover:opacity-90 active:scale-[0.97] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {submitting ? <Spinner size={11} /> : <IconSend />}
              Reply
            </button>
          </div>
        </div>
      </div>
    </motion.form>
  );
}

/* ─── Comment card (parent + lazily loaded thread) ───────────────── */
function CommentCard({ comment, actions, currentUser, requireAuth }) {
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyTarget, setReplyTarget] = useState(null);
  const [threadOpen, setThreadOpen] = useState(false);
  const [editing, setEditing] = useState(false);

  const replies = useReplies(comment.id, threadOpen && comment.replyCount > 0);
  const replyItems = replies.data?.pages.flatMap((p) => p.items) ?? [];

  const like = (c) => requireAuth(() => actions.like.mutate({ id: c.id, liked: !c.liked }));
  const openReplyTo = (target) =>
    requireAuth(() => {
      setReplyTarget(target);
      setReplyOpen(true);
      if (target) setThreadOpen(true);
    });
  const closeReply = () => { setReplyOpen(false); setReplyTarget(null); };

  function submitReply(text) {
    actions.post.mutate(
      { text, parentId: comment.id },
      { onSuccess: () => { closeReply(); setThreadOpen(true); } },
    );
  }

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: EASE }}
      className="flex gap-3 py-4 border-b border-white/[0.04] last:border-0"
      data-testid="comment"
    >
      <Avatar name={comment.name} src={comment.avatarUrl} />
      <div className="flex-1 min-w-0">
        <Meta comment={comment} />
        <CommentBody
          comment={comment}
          editing={editing}
          saving={actions.edit.isPending}
          onCancelEdit={() => setEditing(false)}
          onSaveEdit={(text) => actions.edit.mutate({ id: comment.id, text }, { onSuccess: () => setEditing(false) })}
        />

        {!editing && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
            {!comment.isDeleted && (
              <>
                <LikeButton liked={comment.liked} count={comment.likes} onClick={() => like(comment)} />
                <button
                  onClick={() => (replyOpen && !replyTarget ? closeReply() : openReplyTo(null))}
                  className={`text-[11px] font-semibold transition-colors ${
                    replyOpen && !replyTarget ? "text-primary" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Reply
                </button>
              </>
            )}

            {comment.replyCount > 0 && (
              <motion.button
                type="button"
                onClick={() => setThreadOpen((open) => { if (open) closeReply(); return !open; })}
                aria-expanded={threadOpen}
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                className={`group/thread inline-flex items-center gap-1.5 rounded-full border py-1 pl-1.5 pr-3 text-[11px] font-semibold transition-all duration-200 ${
                  threadOpen
                    ? "border-primary/40 bg-primary/10 text-primary shadow-[0_0_0_1px_oklch(0.78_0.15_175_/_0.15)]"
                    : "border-white/10 bg-white/[0.02] text-muted-foreground hover:border-primary/30 hover:bg-primary/5 hover:text-primary"
                }`}
              >
                <span className={`grid h-5 w-5 place-items-center rounded-full transition-colors ${threadOpen ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"}`}>
                  <IconChevron open={threadOpen} />
                </span>
                <span className="tracking-tight">{threadOpen ? "Hide replies" : "View replies"}</span>
                {!threadOpen && (
                  <span className="grid h-4 min-w-4 place-items-center rounded-full bg-primary/15 px-1 text-[10px] font-bold tabular-nums text-primary">
                    {comment.replyCount}
                  </span>
                )}
              </motion.button>
            )}

            {comment.isMine && (
              <OwnerActions
                busy={actions.remove.isPending}
                onEdit={() => setEditing(true)}
                onDelete={() => actions.remove.mutate({ id: comment.id })}
              />
            )}
            <ReportAction comment={comment} actions={actions} requireAuth={requireAuth} />
          </div>
        )}

        <AnimatePresence initial={false}>
          {replyOpen && (
            <div key="composer" className="mt-3">
              <ReplyComposer
                target={replyTarget}
                currentUser={currentUser}
                submitting={actions.post.isPending}
                onSubmit={submitReply}
                onCancel={closeReply}
              />
            </div>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {threadOpen && comment.replyCount > 0 && (
            <motion.div
              key="thread"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.35, ease: EASE }}
              className="overflow-hidden"
            >
              <div className="relative mt-3 ml-[14px] pl-4 sm:ml-[17px] sm:pl-5">
                <div aria-hidden className="pointer-events-none absolute left-0 top-1 bottom-1 w-px bg-gradient-to-b from-primary/35 via-primary/15 to-transparent" />

                {replies.isLoading && <div className="py-2 text-muted-foreground"><Spinner /></div>}
                <motion.div layout className="flex flex-col">
                  {replyItems.map((r) => (
                    <ReplyRow key={r.id} reply={r} actions={actions} onLike={like} onReply={(name) => openReplyTo(name)} requireAuth={requireAuth} />
                  ))}
                </motion.div>

                {replies.hasNextPage && (
                  <button
                    onClick={() => replies.fetchNextPage()}
                    disabled={replies.isFetchingNextPage}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.02] py-1 pl-2.5 pr-3 text-[11px] font-semibold text-muted-foreground transition-all duration-200 hover:border-primary/30 hover:bg-primary/5 hover:text-primary"
                  >
                    {replies.isFetchingNextPage ? <Spinner size={11} /> : <IconChevron open={false} />}
                    Show more replies
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.article>
  );
}

/* ─── main export ────────────────────────────────────────────────── */
const SORTS = [
  { key: "newest", label: "Newest first" },
  { key: "top", label: "Top" },
];

export function CommentsSection({ mediaType, tmdbId, title } = {}) {
  const { user, isAuthenticated } = useAuth();
  const requireSignIn = useRequireSignIn();
  const requireAuth = (action) => (isAuthenticated ? action() : requireSignIn());

  const [sort, setSort] = useState("newest");
  const [text, setText] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [focused, setFocused] = useState(false);
  const textareaRef = useRef(null);
  const feedRef = useRef(null);

  const query = useComments({ mediaType, tmdbId, sort });
  const actions = useCommentActions({ mediaType, tmdbId, title });
  const comments = query.data?.pages.flatMap((p) => p.items) ?? [];
  const error = actions.post.error || actions.edit.error || actions.remove.error || actions.like.error || actions.report.error;

  function handleTextChange(e) {
    setText(e.target.value);
    const ta = textareaRef.current;
    if (ta) {
      ta.style.height = "auto";
      ta.style.height = `${ta.scrollHeight}px`;
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    actions.post.mutate(
      { text: trimmed, spoiler },
      {
        onSuccess: () => {
          setText("");
          setSpoiler(false);
          setFocused(false);
          if (textareaRef.current) textareaRef.current.style.height = "auto";
          if (sort !== "newest") setSort("newest");
          if (feedRef.current) feedRef.current.scrollTop = 0;
        },
      },
    );
  }

  function handleFeedScroll(e) {
    const el = e.currentTarget;
    if (query.hasNextPage && !query.isFetchingNextPage && el.scrollHeight - el.scrollTop - el.clientHeight < 120) {
      query.fetchNextPage();
    }
  }

  const canSubmit = text.trim().length > 0 && !actions.post.isPending;

  return (
    <motion.div {...fade(0.18)} className="glass-panel rounded-2xl p-3 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch sm:gap-5">

        {/* ════════════ LEFT — comment panel ════════════ */}
        <div className="flex w-full flex-col sm:w-[78%]">
          <div className="flex flex-col bg-transparent">

            {/* ── A: Leave Your Comment ── */}
            <div className="pb-4 sm:pb-5">
              <div className="flex items-center gap-2 mb-4">
                <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
                  </svg>
                </div>
                <h3 className="text-sm font-semibold tracking-tight">Leave Your Comment</h3>
              </div>

              {!isAuthenticated ? (
                <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-white/10 bg-white/[0.02] px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-muted-foreground">
                    Sign in to comment, reply and like. Reading is open to everyone.
                  </p>
                  <button
                    onClick={requireSignIn}
                    className="shrink-0 rounded-full bg-primary px-5 py-1.5 text-xs font-bold text-primary-foreground"
                  >
                    Sign in to comment
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="flex flex-col gap-3">
                  <div className="flex gap-3">
                    <Avatar name={nameOf(user)} src={user.avatar_url} />
                    <div className="relative flex-1">
                      <textarea
                        ref={textareaRef}
                        rows={3}
                        value={text}
                        maxLength={MAX_LENGTH}
                        onChange={handleTextChange}
                        onFocus={() => setFocused(true)}
                        onBlur={() => { if (!text) setFocused(false); }}
                        placeholder={`Share your thoughts${title ? ` about ${title}` : ""}…`}
                        className="w-full resize-none overflow-hidden rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/40 focus:border-primary/30 focus:outline-none focus:ring-1 focus:ring-primary/15 transition-colors"
                      />
                      {text.length > 200 && (
                        <span className="absolute bottom-2 right-3 text-[10px] text-muted-foreground/40">{text.length}/{MAX_LENGTH}</span>
                      )}
                    </div>
                  </div>

                  <AnimatePresence>
                    {(focused || text) && (
                      <motion.div
                        key="action-row"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease: EASE }}
                        className="flex items-center justify-between gap-3"
                      >
                        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted-foreground">
                          <input type="checkbox" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} className="accent-[var(--color-primary,#2dd4bf)]" />
                          Contains spoilers
                        </label>
                        <button
                          type="submit"
                          disabled={!canSubmit}
                          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-primary px-5 py-1.5 text-xs font-bold text-primary-foreground shadow-sm transition-all duration-200 hover:opacity-90 active:scale-[0.97] disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {actions.post.isPending ? <><Spinner />Posting…</> : <><IconSend />Post</>}
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </form>
              )}

              {error && (
                <p role="alert" className="mt-3 whitespace-pre-line rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {apiErrorMessage(error)}
                </p>
              )}
            </div>

            {/* ── divider with inline label ── */}
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-white/5" />
              <div className="flex shrink-0 items-center gap-1.5">
                <div className="grid h-6 w-6 place-items-center rounded-md bg-primary/10 text-primary">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                  </svg>
                </div>
                <span className="text-[11px] font-semibold text-muted-foreground">Comments Feed</span>
              </div>
              <div className="h-px flex-1 bg-white/5" />
            </div>

            {/* ── B: Comments Feed — fixed-height scrollable, loads more on scroll ── */}
            <div className="flex flex-col">
              <div className="flex items-center justify-end gap-1 pt-3 pb-1">
                {SORTS.map((s) => (
                  <button
                    key={s.key}
                    onClick={() => setSort(s.key)}
                    aria-pressed={sort === s.key}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                      sort === s.key ? "bg-primary/15 text-primary" : "text-muted-foreground/60 hover:text-foreground"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div
                ref={feedRef}
                onScroll={handleFeedScroll}
                className="scroll-hide h-[420px] overflow-y-auto"
                style={{ scrollBehavior: "smooth" }}
              >
                {query.isLoading ? (
                  <div className="flex h-full items-center justify-center text-muted-foreground"><Spinner size={18} /></div>
                ) : query.isError ? (
                  <div className="flex h-full items-center justify-center px-6 text-center text-xs text-red-300">
                    {apiErrorMessage(query.error, "Couldn't load comments.")}
                  </div>
                ) : comments.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 text-muted-foreground">
                    <div className="grid h-12 w-12 place-items-center rounded-full border border-dashed border-white/10 bg-white/[0.02]">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="opacity-50">
                        <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                      </svg>
                    </div>
                    <span className="text-xs font-medium">No comments yet</span>
                    <span className="text-[11px] text-muted-foreground/50">Be the first to share your thoughts</span>
                  </div>
                ) : (
                  <motion.div layout className="flex flex-col">
                    <AnimatePresence initial={false}>
                      {comments.map((c) => (
                        <CommentCard key={c.id} comment={c} actions={actions} currentUser={user} requireAuth={requireAuth} />
                      ))}
                    </AnimatePresence>
                    {query.isFetchingNextPage && <div className="flex justify-center py-3 text-muted-foreground"><Spinner /></div>}
                    {query.hasNextPage && !query.isFetchingNextPage && (
                      <button onClick={() => query.fetchNextPage()} className="mx-auto my-3 rounded-full border border-white/10 px-4 py-1 text-[11px] font-semibold text-muted-foreground hover:text-primary">
                        Load more comments
                      </button>
                    )}
                  </motion.div>
                )}
              </div>

              <div className="pointer-events-none -mt-6 h-6 rounded-b-xl bg-gradient-to-t from-[oklch(0.22_0.006_240/0.9)] to-transparent" />
            </div>
          </div>
        </div>

        {/* ════════════ RIGHT COLUMN (unchanged) ════════════ */}
        <div className="hidden w-full flex-col sm:flex sm:w-[22%]">
          <section className="mb-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-white/5 bg-white/[0.02] p-4">
            <h3 className="mb-4 text-xs font-semibold uppercase tracking-widest text-muted-foreground">Future Section</h3>
            <div className="flex flex-col items-center gap-2 text-muted-foreground">
              <div className="grid h-8 w-8 place-items-center rounded-full border border-dashed border-white/10 bg-white/[0.02]">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="opacity-40">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" /><line x1="12" y1="8" x2="12" y2="16" /><line x1="8" y1="12" x2="16" y2="12" />
                </svg>
              </div>
              <span className="text-[11px] font-medium">Coming Soon</span>
            </div>
          </section>

          <section className="relative w-full shrink-0" style={{ aspectRatio: "1 / 1" }}>
            <img
              src="https://plain-eeur-prod-public.komododecks.com/202607/22/VHE3woxN7LfFXoXHSLSb/image.png"
              alt="Character Artwork"
              className="absolute inset-0 h-full w-full object-contain"
            />
          </section>
        </div>
      </div>
    </motion.div>
  );
}
