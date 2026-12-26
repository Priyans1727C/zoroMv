import { useCallback, useState } from "react";
import { Link } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { fetchUsers, updateUser } from "../api/adminService";
import { nameOf } from "../../account/profile";
import useAuth from "../../auth/hooks/useAuth";
import { timeAgo } from "../../comments/api/commentService";
import Avatar from "../../../layouts/components/Avatar";
import { Notice } from "../../shared/components/page/TitleGrid";
import { chip } from "../../shared/components/page/styles";
import { Badge, ConfirmButton, ErrorNote, ListState, Pager, SearchBox, SmallButton } from "./ui";

const FILTERS = [["all", "Everyone"], ["admins", "Admins"], ["blocked", "Blocked"]];

const ago = (iso) => timeAgo(iso).replace("Just now", "just now");

function UserRow({ user, isMe, busy, onChange }) {
  const isAdmin = user.role === "admin";
  return (
    <li className="flex flex-col gap-3 border-b border-white/5 py-4 last:border-0 lg:flex-row lg:items-center" data-testid="user-row">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar user={user} className={`h-11 w-11 shrink-0 text-sm ${user.is_active ? "" : "opacity-40"}`} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="truncate font-semibold">{nameOf(user)}</p>
            {isAdmin && <Badge tone="primary">Admin</Badge>}
            {!user.is_active && <Badge tone="danger">Blocked</Badge>}
          </div>
          <p className="truncate text-sm text-muted-foreground">{user.email}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Joined {ago(user.created_at)}
            {user.last_login_at && ` · Last visit ${ago(user.last_login_at)}`}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link to="?tab=notifications" state={{ to: user }} className="inline-flex min-h-10 items-center rounded-xl px-3.5 text-xs font-semibold text-muted-foreground outline-none hover:bg-white/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/70">
          Message
        </Link>
        <Link to={`?tab=comments&view=all&user=${user.id}`} className="inline-flex min-h-10 items-center rounded-xl px-3.5 text-xs font-semibold text-muted-foreground outline-none hover:bg-white/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/70">
          Comments
        </Link>
        {isMe ? (
          <span className="px-3.5 text-xs text-muted-foreground">This is you</span>
        ) : (
          <>
            <ConfirmButton
              tone="plain"
              disabled={busy}
              confirmLabel={isAdmin ? "Confirm: remove admin" : "Confirm: make admin"}
              onConfirm={() => onChange({ role: isAdmin ? "user" : "admin" })}
            >
              {isAdmin ? "Remove admin" : "Make admin"}
            </ConfirmButton>
            {user.is_active ? (
              <ConfirmButton disabled={busy} confirmLabel="Confirm: block" onConfirm={() => onChange({ is_active: false })}>Block</ConfirmButton>
            ) : (
              <SmallButton disabled={busy} onClick={() => onChange({ is_active: true })}>Unblock</SmallButton>
            )}
          </>
        )}
      </div>
    </li>
  );
}

export default function Users() {
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState({ q: "", show: "all", page: 1 });
  const search = useCallback((q) => setFilter((f) => (f.q === q ? f : { ...f, q, page: 1 })), []);
  const query = useQuery({
    queryKey: ["admin", "users", filter],
    queryFn: () => fetchUsers(filter),
    placeholderData: keepPreviousData,
  });
  const change = useMutation({
    mutationFn: ({ id, changes }) => updateUser(id, changes),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin"] }),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchBox label="Search by name or email" onSearch={search} />
        <div className="flex gap-2">
          {FILTERS.map(([key, label]) => (
            <button key={key} aria-pressed={filter.show === key} onClick={() => setFilter((f) => ({ ...f, show: key, page: 1 }))} className={chip(filter.show === key)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">Blocked people are signed out and can't sign in again. Their comments stay up.</p>
      <ErrorNote error={change.error} />
      <ListState query={query} isEmpty={!query.data?.items.length} empty={<Notice title="Nobody found" />}>
        <ul className="glass-panel rounded-3xl px-4 sm:px-6">
          {query.data?.items.map((user) => (
            <UserRow
              key={user.id}
              user={user}
              isMe={user.id === me.id}
              busy={change.isPending}
              onChange={(changes) => change.mutate({ id: user.id, changes })}
            />
          ))}
        </ul>
        <Pager data={query.data} onPage={(page) => setFilter((f) => ({ ...f, page }))} />
      </ListState>
    </div>
  );
}
