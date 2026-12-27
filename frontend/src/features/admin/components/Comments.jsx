import { useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";

import { deleteReportedComment, dismissReports, fetchAllComments, fetchReportedComments } from "../api/adminService";
import { timeAgo } from "../../comments/api/commentService";
import { Notice } from "../../shared/components/page/TitleGrid";
import { chip } from "../../shared/components/page/styles";
import { Badge, ConfirmButton, ErrorNote, ListState, Pager, SearchBox, SmallButton } from "./ui";

function CommentRow({ comment: c, busy, onKeep, onDelete }) {
  const episode = c.season != null ? ` S${c.season} E${c.episode}` : "";
  return (
    <li className="border-b border-white/5 py-4 last:border-0" data-testid="admin-comment">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="font-semibold">{c.author?.display_name ?? "Deleted user"}</span>
        <span className="text-muted-foreground">
          {c.parent_id ? "replied on" : "on"}{" "}
          <Link to={`/find/${c.media_type}/${c.tmdb_id}`} className="text-foreground/90 underline-offset-4 hover:text-primary hover:underline">
            {c.title || `${c.media_type === "tv" ? "Series" : "Movie"} ${c.tmdb_id}`}{episode}
          </Link>
          {" · "}{timeAgo(c.created_at)}
        </span>
        {c.spoiler && <Badge>Spoiler</Badge>}
        {c.hidden && <Badge tone="danger">Hidden from viewers</Badge>}
      </div>
      <p className="mt-2 max-w-3xl whitespace-pre-wrap text-[15px] leading-relaxed [overflow-wrap:anywhere]">{c.text}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {c.report_count > 0 && (
          <p className="mr-auto text-xs text-red-300">
            {c.report_count} {c.report_count === 1 ? "report" : "reports"}: {Object.entries(c.reasons).map(([reason, n]) => `${reason} (${n})`).join(", ")}
          </p>
        )}
        {c.report_count > 0 && <SmallButton disabled={busy} onClick={onKeep}>Keep comment</SmallButton>}
        <ConfirmButton disabled={busy} confirmLabel="Confirm: delete" onConfirm={onDelete}>Delete</ConfirmButton>
      </div>
    </li>
  );
}

export default function Comments() {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const showAll = params.get("view") === "all";
  const userId = params.get("user");
  const [{ q, page }, setFilter] = useState({ q: "", page: 1 });
  const search = useCallback((text) => setFilter((f) => (f.q === text ? f : { q: text, page: 1 })), []);

  const reported = useQuery({ queryKey: ["admin", "reports"], queryFn: () => fetchReportedComments(100), enabled: !showAll });
  const all = useQuery({
    queryKey: ["admin", "comments", { q, page, userId }],
    queryFn: () => fetchAllComments({ q, page, userId }),
    placeholderData: keepPreviousData,
    enabled: showAll,
  });
  const act = useMutation({
    mutationFn: ({ id, keep }) => (keep ? dismissReports(id) : deleteReportedComment(id)),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      queryClient.invalidateQueries({ queryKey: ["comments"] });
    },
  });

  const query = showAll ? all : reported;
  const items = (showAll ? all.data?.items : reported.data) ?? [];
  const open = (view) => {
    setFilter({ q: "", page: 1 });
    setParams(view ? { tab: "comments", view } : { tab: "comments" });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex gap-2">
          <button aria-pressed={!showAll} onClick={() => open(null)} className={chip(!showAll)}>Reported</button>
          <button aria-pressed={showAll} onClick={() => open("all")} className={chip(showAll)}>All comments</button>
        </div>
        {showAll && <SearchBox label="Search comments or titles" onSearch={search} />}
      </div>
      {showAll && userId && (
        <button onClick={() => open("all")} className={chip(true)}>
          {items[0]?.author ? `Only ${items[0].author.display_name}` : "Only one person"} <X className="h-3.5 w-3.5" aria-label="Show everyone" />
        </button>
      )}
      <ErrorNote error={act.error} />
      <ListState
        query={query}
        isEmpty={!items.length}
        empty={<Notice title={showAll ? "No comments found" : "No reported comments"}>{!showAll && "Comments that viewers report show up here."}</Notice>}
      >
        <ul className="glass-panel rounded-3xl px-4 sm:px-6">
          {items.map((c) => (
            <CommentRow
              key={c.id}
              comment={c}
              busy={act.isPending}
              onKeep={() => act.mutate({ id: c.id, keep: true })}
              onDelete={() => act.mutate({ id: c.id })}
            />
          ))}
        </ul>
        {showAll && <Pager data={all.data} onPage={(next) => setFilter((f) => ({ ...f, page: next }))} />}
      </ListState>
    </div>
  );
}
