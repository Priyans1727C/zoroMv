import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Film } from "lucide-react";

import { TMDB_IMAGE_BASE_URL } from "../../../api/axios";
import { fetchStats } from "../api/adminService";
import { Notice } from "../../shared/components/page/TitleGrid";
import { ListState } from "./ui";

function Stat({ to, label, value, note, alert }) {
  return (
    <Link to={to} className="group rounded-2xl p-3 outline-none transition-colors hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-primary/70 sm:p-4">
      <p className="text-sm text-muted-foreground group-hover:text-foreground">{label}</p>
      <p className="mt-1 text-3xl font-bold sm:text-4xl">{value.toLocaleString()}</p>
      <p className={`mt-1 text-xs ${alert ? "font-semibold text-red-300" : "text-muted-foreground"}`}>{note}</p>
    </Link>
  );
}

export default function Overview() {
  const query = useQuery({ queryKey: ["admin", "stats"], queryFn: fetchStats });
  const stats = query.data;

  return (
    <ListState query={query}>
      {stats && (
        <div className="space-y-8">
          <section aria-label="Totals" className="glass-panel grid grid-cols-2 gap-1 rounded-3xl p-3 sm:p-4 lg:grid-cols-4">
            <Stat to="?tab=users" label="Users" value={stats.users} note={`${stats.new_users} new this week`} />
            <Stat to="?tab=comments&view=all" label="Comments" value={stats.comments} note={`${stats.new_comments} new this week`} />
            <Stat
              to="?tab=comments"
              label="Reported comments"
              value={stats.reported_comments}
              note={stats.reported_comments ? "Waiting for review" : "Nothing to review"}
              alert={stats.reported_comments > 0}
            />
            <Stat
              to="?tab=servers"
              label="Servers on"
              value={stats.enabled_servers}
              note={stats.enabled_servers ? `of ${stats.servers}` : "Nobody can watch right now"}
              alert={!stats.enabled_servers}
            />
          </section>

          <section>
            <h2 className="text-xl font-bold">Most watched</h2>
            <p className="mt-1 text-sm text-muted-foreground">By signed-in viewers in the last 30 days.</p>
            {stats.most_watched.length ? (
              <ol className="mt-4 grid gap-x-8 sm:grid-cols-2">
                {stats.most_watched.map((title) => (
                  <li key={`${title.media_type}-${title.tmdb_id}`} className="border-b border-white/5">
                    <Link to={`/find/${title.media_type}/${title.tmdb_id}`} className="group flex items-center gap-4 rounded-xl py-3 outline-none focus-visible:ring-2 focus-visible:ring-primary/70">
                      {title.poster_path ? (
                        <img src={`${TMDB_IMAGE_BASE_URL}w185${title.poster_path}`} alt="" loading="lazy" className="h-16 w-11 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <span className="grid h-16 w-11 shrink-0 place-items-center rounded-lg bg-surface-2"><Film className="h-4 w-4 text-white/20" /></span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold group-hover:text-primary">{title.title}</span>
                        <span className="text-xs text-muted-foreground">{title.media_type === "tv" ? "Series" : "Movie"}</span>
                      </span>
                      <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                        {title.viewers} {title.viewers === 1 ? "viewer" : "viewers"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <Notice title="Nothing watched yet" />
            )}
          </section>
        </div>
      )}
    </ListState>
  );
}
