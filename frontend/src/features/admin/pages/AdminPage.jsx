import { useState } from "react";
import { Navigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Check, EyeOff, Flag, Loader2, Server, ShieldCheck, Trash2 } from "lucide-react";

import useAuth from "../../auth/hooks/useAuth";
import { apiErrorMessage } from "../../../api/client";
import { timeAgo } from "../../comments/api/commentService";
import {
  deleteReportedComment,
  dismissReports,
  fetchAdminServers,
  fetchReportedComments,
  updateServer,
} from "../api/adminService";

const REPORTS_KEY = ["admin", "reports"];
const SERVERS_KEY = ["admin", "servers"];

function Panel({ icon: Icon, title, children, count }) {
  return (
    <section className="glass-panel space-y-4 rounded-3xl p-6 sm:p-8">
      <h3 className="flex items-center gap-2 text-lg font-semibold">
        <Icon className="h-5 w-5 text-primary" /> {title}
        {count != null && <span className="rounded-full bg-primary/15 px-2 text-xs font-bold text-primary">{count}</span>}
      </h3>
      {children}
    </section>
  );
}

function ModerationQueue() {
  const queryClient = useQueryClient();
  const reports = useQuery({ queryKey: REPORTS_KEY, queryFn: () => fetchReportedComments(50) });
  const act = useMutation({
    mutationFn: ({ id, action }) => (action === "dismiss" ? dismissReports(id) : deleteReportedComment(id)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: REPORTS_KEY });
      queryClient.invalidateQueries({ queryKey: ["comments"] });
    },
  });
  const items = reports.data ?? [];

  return (
    <Panel icon={Flag} title="Reported comments" count={reports.isSuccess ? items.length : null}>
      {reports.isLoading && <Loader2 className="h-5 w-5 animate-spin text-primary" />}
      {(reports.error || act.error) && (
        <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-300">{apiErrorMessage(reports.error || act.error)}</p>
      )}
      {reports.isSuccess && items.length === 0 && <p className="text-sm text-muted-foreground">Nothing to review. 🎉</p>}
      <ul className="space-y-3">
        {items.map((c) => (
          <li key={c.id} className="rounded-2xl bg-white/[0.03] p-4 ring-1 ring-white/5" data-testid="reported-comment">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{c.author?.display_name ?? "Unknown"}</span>
              <span>@{c.author?.username}</span>
              <span>· {timeAgo(c.created_at)}</span>
              <span>· {c.media_type} {c.tmdb_id}{c.title ? ` (${c.title})` : ""}</span>
              {c.hidden && (
                <span className="flex items-center gap-1 rounded bg-red-500/15 px-1.5 font-bold text-red-300"><EyeOff className="h-3 w-3" /> Hidden</span>
              )}
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm">{c.text}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-red-300">{c.report_count} report{c.report_count === 1 ? "" : "s"}</span>
              {Object.entries(c.reasons ?? {}).map(([reason, n]) => (
                <span key={reason} className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-muted-foreground">{reason} × {n}</span>
              ))}
              <div className="ml-auto flex gap-2">
                <button
                  onClick={() => act.mutate({ id: c.id, action: "dismiss" })}
                  disabled={act.isPending}
                  className="flex items-center gap-1 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-semibold hover:bg-white/10"
                >
                  <Check className="h-3.5 w-3.5" /> Keep
                </button>
                <button
                  onClick={() => act.mutate({ id: c.id, action: "delete" })}
                  disabled={act.isPending}
                  className="flex items-center gap-1 rounded-xl bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/25"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function PriorityInput({ server, onSave, disabled }) {
  const [value, setValue] = useState(String(server.priority));
  const commit = () => {
    const n = Number.parseInt(value, 10);
    if (Number.isFinite(n) && n !== server.priority) onSave(n);
    else setValue(String(server.priority));
  };
  return (
    <input
      type="number"
      min={0}
      max={10000}
      value={value}
      disabled={disabled}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      aria-label={`Priority of ${server.name}`}
      className="h-9 w-20 rounded-lg bg-surface-2/50 px-2 text-sm outline-none ring-1 ring-white/10 focus:ring-primary/50"
    />
  );
}

function ServersTable() {
  const queryClient = useQueryClient();
  const servers = useQuery({ queryKey: SERVERS_KEY, queryFn: fetchAdminServers });
  const save = useMutation({
    mutationFn: ({ key, changes }) => updateServer(key, changes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SERVERS_KEY });
      queryClient.invalidateQueries({ queryKey: ["streaming"] });
    },
  });
  const rows = [...(servers.data ?? [])].sort((a, b) => a.priority - b.priority);

  return (
    <Panel icon={Server} title="Streaming servers" count={servers.isSuccess ? rows.length : null}>
      <p className="text-xs text-muted-foreground">Lower priority shows first. Disabled servers are hidden from viewers.</p>
      {servers.isLoading && <Loader2 className="h-5 w-5 animate-spin text-primary" />}
      {(servers.error || save.error) && (
        <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-300">{apiErrorMessage(servers.error || save.error)}</p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="py-2 pr-4">Server</th>
              <th className="py-2 pr-4">Audio</th>
              <th className="py-2 pr-4">Priority</th>
              <th className="py-2">Enabled</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.key} className="border-t border-white/5" data-testid="server-row">
                <td className="py-2.5 pr-4">
                  <p className="font-semibold">{s.name}</p>
                  <p className="max-w-[280px] truncate text-[11px] text-muted-foreground" title={s.movie_url_template}>{s.key} · {s.movie_url_template}</p>
                </td>
                <td className="py-2.5 pr-4 uppercase">{s.category}</td>
                <td className="py-2.5 pr-4">
                  <PriorityInput
                    key={s.priority}
                    server={s}
                    disabled={save.isPending}
                    onSave={(priority) => save.mutate({ key: s.key, changes: { priority } })}
                  />
                </td>
                <td className="py-2.5">
                  <button
                    role="switch"
                    aria-checked={s.enabled}
                    aria-label={`${s.enabled ? "Disable" : "Enable"} ${s.name}`}
                    disabled={save.isPending}
                    onClick={() => save.mutate({ key: s.key, changes: { enabled: !s.enabled } })}
                    className={`relative h-6 w-11 rounded-full transition-colors ${s.enabled ? "bg-primary" : "bg-white/15"}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${s.enabled ? "left-[22px]" : "left-0.5"}`} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** /admin: moderation and server settings. Only for accounts with the admin role. */
export default function AdminPage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  if (isLoading) return null;
  if (!isAuthenticated || user.role !== "admin") return <Navigate to="/" replace />;

  return (
    <div className="space-y-8">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="glass-panel relative overflow-hidden rounded-3xl p-7 sm:p-9"
      >
        <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-primary">
          <ShieldCheck className="h-3.5 w-3.5" /> Admin
        </p>
        <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Moderation & servers</h2>
      </motion.div>
      <ModerationQueue />
      <ServersTable />
    </div>
  );
}
