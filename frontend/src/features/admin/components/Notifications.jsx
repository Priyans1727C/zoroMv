import { useCallback, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, X } from "lucide-react";

import { deleteNotification, fetchSentNotifications, fetchUsers, saveNotification } from "../api/adminService";
import { nameOf } from "../../account/profile";
import { timeAgo } from "../../comments/api/commentService";
import Avatar from "../../../layouts/components/Avatar";
import { Notice } from "../../shared/components/page/TitleGrid";
import { chip, field, ghostPill, primaryPill } from "../../shared/components/page/styles";
import { Badge, ConfirmButton, ErrorNote, Field, ListState, Pager, SearchBox, SmallButton } from "./ui";

const KINDS = { news: "News", release: "New title" };
const EMPTY = { kind: "news", title: "", message: "", link: "" };

/** Accepts a full address of this site too, as copied from the address bar. */
const toPath = (link) => (link.startsWith(`${window.location.origin}/`) ? link.slice(window.location.origin.length) : link);

/** Finds the person a message goes to. */
function RecipientPicker({ onPick }) {
  const [q, setQ] = useState("");
  const search = useCallback((text) => setQ(text), []);
  const query = useQuery({
    queryKey: ["admin", "users", { q, show: "all", page: 1 }],
    queryFn: () => fetchUsers({ q, show: "all", page: 1 }),
    placeholderData: keepPreviousData,
  });
  const people = query.data?.items.slice(0, 5) ?? [];

  return (
    <div className="space-y-2">
      <SearchBox label="Find a person by name or email" onSearch={search} />
      <ErrorNote error={query.error} />
      {query.isSuccess && !people.length && <p className="text-sm text-muted-foreground">Nobody found.</p>}
      <ul className="sm:max-w-sm">
        {people.map((person) => (
          <li key={person.id}>
            <button type="button" onClick={() => onPick(person)} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left outline-none hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-primary/70">
              <Avatar user={person} className="h-9 w-9 shrink-0 text-xs" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{nameOf(person)}</span>
                <span className="block truncate text-xs text-muted-foreground">{person.email}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Writes a new notification (to `initialRecipient`, if given), or corrects `item`. */
function NotificationForm({ item, initialRecipient = null, onSubmit, onCancel, isSaving, error }) {
  const [isPersonal, setIsPersonal] = useState(item ? item.kind === "message" : Boolean(initialRecipient));
  const [recipient, setRecipient] = useState(initialRecipient);
  const [values, setValues] = useState(item ? { ...item, link: item.link ?? "" } : EMPTY);
  const bind = (name) => ({ value: values[name], onChange: (event) => setValues({ ...values, [name]: event.target.value }) });

  function submit(event) {
    event.preventDefault();
    const { kind, title, message, link } = values;
    const changes = { kind: isPersonal ? "message" : kind, title, message, link: toPath(link.trim()) || null };
    if (item) onSubmit({ id: item.id, ...changes });
    else onSubmit(isPersonal ? { ...changes, user_id: recipient.id } : changes);
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-[1fr_12rem]" data-testid="notification-form">
      {!item && (
        <div className="space-y-3 sm:col-span-2">
          <p id="send-to" className="text-sm font-medium">Send to</p>
          <div role="group" aria-labelledby="send-to" className="flex gap-2">
            <button type="button" aria-pressed={!isPersonal} onClick={() => setIsPersonal(false)} className={chip(!isPersonal)}>Everyone</button>
            <button type="button" aria-pressed={isPersonal} onClick={() => setIsPersonal(true)} className={chip(isPersonal)}>One person</button>
          </div>
          {isPersonal && (recipient ? (
            <div className="flex items-center gap-3 rounded-2xl bg-white/5 p-3 sm:max-w-sm" data-testid="recipient">
              <Avatar user={recipient} className="h-9 w-9 shrink-0 text-xs" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{nameOf(recipient)}</p>
                <p className="truncate text-xs text-muted-foreground">{recipient.email}</p>
              </div>
              <SmallButton aria-label="Choose someone else" onClick={() => setRecipient(null)}><X className="h-4 w-4" /></SmallButton>
            </div>
          ) : <RecipientPicker onPick={setRecipient} />)}
        </div>
      )}
      <div className={isPersonal ? "sm:col-span-2" : ""}>
        <Field label="Title">{(id) => <input id={id} required maxLength={80} className={field} {...bind("title")} />}</Field>
      </div>
      {!isPersonal && <Field label="Type">
        {(id) => (
          <select id={id} className={field} {...bind("kind")}>
            {Object.entries(KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        )}
      </Field>}
      <div className="space-y-4 sm:col-span-2">
        <Field label="Message (optional)">
          {(id) => <textarea id={id} rows={3} maxLength={300} className={`${field} h-auto resize-y py-3`} {...bind("message")} />}
        </Field>
        <Field label="Opens page (optional)" hint="A page on this site, like /find/movie/603. You can paste its address.">
          {(id) => <input id={id} maxLength={300} autoCapitalize="none" placeholder="/find/movie/603" className={field} {...bind("link")} />}
        </Field>
        <ErrorNote error={error} />
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={isSaving || (isPersonal && !item && !recipient)} className={primaryPill}>
            {isSaving && <Loader2 className="h-4 w-4 animate-spin" />} {item ? "Save" : isPersonal ? "Send message" : "Send to everyone"}
          </button>
          <button type="button" onClick={onCancel} className={ghostPill}>Cancel</button>
        </div>
      </div>
    </form>
  );
}

export default function Notifications() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { state } = useLocation(); // { to: user } when coming from "Message" on the Users tab
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(state?.to ? "" : null); // a notification's id, "" for a new one, null for none
  const query = useQuery({
    queryKey: ["admin", "sent", page],
    queryFn: () => fetchSentNotifications(page),
    placeholderData: keepPreviousData,
  });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "sent"] });
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };
  const close = () => {
    setEditing(null);
    if (state?.to) navigate("?tab=notifications", { replace: true }); // or a reload opens the form again
  };
  const save = useMutation({ mutationFn: saveNotification, onSuccess: () => { close(); refresh(); } });
  const remove = useMutation({ mutationFn: deleteNotification, onSettled: refresh });
  const edit = (id) => { save.reset(); setEditing(id); };
  const form = (item) => (
    <NotificationForm item={item} initialRecipient={item ? null : state?.to} isSaving={save.isPending} error={save.error} onCancel={close} onSubmit={save.mutate} />
  );
  const items = query.data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-lg text-sm text-muted-foreground">Tell everyone something (guests see it too), or message one person. They find it under the bell for 90 days.</p>
        {editing !== "" && <button onClick={() => edit("")} className={ghostPill}><Plus className="h-4 w-4" /> New notification</button>}
      </div>
      {editing === "" && <section aria-label="New notification" className="glass-panel rounded-3xl p-4 sm:p-6">{form(null)}</section>}
      <ErrorNote error={remove.error} />
      <ListState query={query} isEmpty={!items.length} empty={<Notice title="Nothing sent yet" />}>
        <ul className="glass-panel rounded-3xl px-4 sm:px-6">
          {items.map((item) => (
            <li key={item.id} className="border-b border-white/5 py-4 last:border-0" data-testid="sent">
              {editing === item.id ? form(item) : (
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold [overflow-wrap:anywhere]">{item.title}</p>
                      {item.kind !== "message" && <Badge>{KINDS[item.kind]}</Badge>}
                    </div>
                    {item.message && <p className="mt-1 max-w-3xl whitespace-pre-wrap text-sm text-foreground/80 [overflow-wrap:anywhere]">{item.message}</p>}
                    <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                      To {item.user_id ? (item.recipient ? `${nameOf(item.recipient)} (${item.recipient.email})` : "a deleted account") : "everyone"} · {timeAgo(item.created_at).replace("Just now", "just now")}
                      {item.link && <> · Opens <Link to={item.link} className="underline-offset-4 hover:text-primary hover:underline">{item.link}</Link></>}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <SmallButton onClick={() => edit(item.id)}>Edit</SmallButton>
                    <ConfirmButton disabled={remove.isPending} confirmLabel="Confirm: delete" onConfirm={() => remove.mutate(item.id)}>Delete</ConfirmButton>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
        <Pager data={query.data} onPage={setPage} />
      </ListState>
    </div>
  );
}
