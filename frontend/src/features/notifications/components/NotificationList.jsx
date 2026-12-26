import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Clapperboard, Mail, Megaphone, MessageCircle, RotateCw } from "lucide-react";

import { timeAgo } from "../../comments/api/commentService";
import { Notice } from "../../shared/components/page/TitleGrid";
import { ghostPill } from "../../shared/components/page/styles";
import useNotifications, { isUnread } from "../hooks/useNotifications";

const ICONS = { news: Megaphone, release: Clapperboard, message: Mail, reply: MessageCircle };

function Row({ item, isNew, onNavigate }) {
  const Icon = ICONS[item.kind] ?? Megaphone;
  const className = `flex items-start gap-3 rounded-2xl p-3 ${isNew ? "bg-primary/10" : ""}`;
  const content = (
    <>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary"><Icon className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold [overflow-wrap:anywhere]">{item.title}{isNew && <span className="sr-only"> (new)</span>}</span>
        {item.message && <span className="mt-0.5 block whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">{item.message}</span>}
        <span className="mt-1 block text-xs text-muted-foreground">{timeAgo(item.created_at)}</span>
      </span>
    </>
  );
  return (
    <li data-testid="notification">
      {item.link ? (
        <Link to={item.link} onClick={onNavigate} className={`${className} outline-none transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/70`}>{content}</Link>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  );
}

/** Marks everything read, but keeps what was new highlighted for as long as it's on screen. */
function Rows({ items, readAt, markAllRead, onNavigate }) {
  const [readBefore] = useState(readAt);
  const newestId = items[0]?.id;
  useEffect(markAllRead, [markAllRead, newestId]);

  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => <Row key={item.id} item={item} isNew={isUnread(item, readBefore)} onNavigate={onNavigate} />)}
    </ul>
  );
}

export default function NotificationList({ onNavigate }) {
  const { query, items, readAt, markAllRead } = useNotifications();
  if (query.isPending) {
    return <div className="space-y-2" aria-hidden>{[0, 1, 2].map((i) => <div key={i} className="shimmer h-16 rounded-2xl bg-surface-2" />)}</div>;
  }
  if (query.isError && !query.data) {
    return <Notice title="Couldn't load notifications" action={<button onClick={() => query.refetch()} className={ghostPill}><RotateCw className="h-4 w-4" /> Try again</button>} />;
  }
  if (!items.length) return <Notice title="No notifications">News and replies to your comments show up here.</Notice>;
  return <Rows items={items} readAt={readAt} markAllRead={markAllRead} onNavigate={onNavigate} />;
}
