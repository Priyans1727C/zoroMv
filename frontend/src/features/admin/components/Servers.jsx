import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, Plus } from "lucide-react";

import { createServer, deleteServer, fetchAdminServers, updateServer } from "../api/adminService";
import { Notice } from "../../shared/components/page/TitleGrid";
import { field, ghostPill, primaryPill } from "../../shared/components/page/styles";
import { ConfirmButton, ErrorNote, Field, ListState, SmallButton } from "./ui";

const AUDIO = { sub: "Subtitled", dub: "Dubbed", all: "Both" };
const NEW_SERVER = { key: "", name: "", category: "sub", movie_url_template: "", tv_url_template: "", priority: 100 };
const SAMPLE_MOVIE_ID = "603"; // The Matrix

/** Adds a server, or edits `server`. */
function ServerForm({ server, onSubmit, onCancel, isSaving, error }) {
  const [values, setValues] = useState(server ?? NEW_SERVER);
  const bind = (name) => ({ value: values[name], onChange: (event) => setValues({ ...values, [name]: event.target.value }) });

  function submit(event) {
    event.preventDefault();
    const { key, name, category, movie_url_template, tv_url_template, priority } = values;
    const changes = {
      name: name.trim(),
      category,
      movie_url_template: movie_url_template.trim(),
      tv_url_template: tv_url_template.trim(),
      priority: Number(priority),
    };
    onSubmit(server ? changes : { ...changes, key });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" data-testid="server-form">
      <Field label="Name">{(id) => <input id={id} required maxLength={40} className={field} {...bind("name")} />}</Field>
      {!server && (
        <Field label="Key" hint="Lowercase letters, numbers and dashes. Can't be changed later.">
          {(id) => <input id={id} required pattern="[a-z0-9][a-z0-9\-]{1,39}" title="2 to 40 lowercase letters, numbers or dashes" autoCapitalize="none" className={field} {...bind("key")} />}
        </Field>
      )}
      <Field label="Audio">
        {(id) => (
          <select id={id} className={field} {...bind("category")}>
            {Object.entries(AUDIO).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        )}
      </Field>
      <Field label="Order" hint="The lowest number is tried first.">
        {(id) => <input id={id} type="number" required min={0} max={10000} className={field} {...bind("priority")} />}
      </Field>
      <div className="sm:col-span-2">
        <Field label="Movie link" hint="Put {id} where the movie's TMDB id goes.">
          {(id) => <input id={id} type="url" required placeholder="https://example.com/movie/{id}" className={field} {...bind("movie_url_template")} />}
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Series link" hint="Needs {id}, {season} and {episode}.">
          {(id) => <input id={id} type="url" required placeholder="https://example.com/tv/{id}/{season}/{episode}" className={field} {...bind("tv_url_template")} />}
        </Field>
      </div>
      <div className="space-y-4 sm:col-span-2">
        <ErrorNote error={error} />
        <div className="flex gap-3">
          <button type="submit" disabled={isSaving} className={primaryPill}>
            {isSaving && <Loader2 className="h-4 w-4 animate-spin" />} {server ? "Save" : "Add server"}
          </button>
          <button type="button" onClick={onCancel} className={ghostPill}>Cancel</button>
        </div>
      </div>
    </form>
  );
}

function Switch({ checked, label, ...props }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`relative h-7 w-12 shrink-0 rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/70 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60 ${checked ? "bg-primary" : "bg-white/15"}`}
      {...props}
    >
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${checked ? "left-6" : "left-1"}`} />
    </button>
  );
}

export default function Servers() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(null); // a server's key, "" for a new one, null for none
  const query = useQuery({ queryKey: ["admin", "servers"], queryFn: fetchAdminServers });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["admin"] });
    queryClient.invalidateQueries({ queryKey: ["streaming"] });
  };
  // The form shows its own errors, so its request is separate from the row buttons'.
  const save = useMutation({
    mutationFn: ({ key, values }) => (key ? updateServer(key, values) : createServer(values)),
    onSuccess: () => { setEditing(null); refresh(); },
  });
  const act = useMutation({
    mutationFn: ({ key, changes }) => (changes ? updateServer(key, changes) : deleteServer(key)),
    onSettled: refresh,
  });
  const edit = (key) => { save.reset(); setEditing(key); };
  const form = (server) => (
    <ServerForm
      server={server}
      isSaving={save.isPending}
      error={save.error}
      onCancel={() => setEditing(null)}
      onSubmit={(values) => save.mutate({ key: server?.key, values })}
    />
  );
  const servers = query.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-lg text-sm text-muted-foreground">The player offers these in this order. Servers that are off are hidden from viewers.</p>
        {editing !== "" && <button onClick={() => edit("")} className={ghostPill}><Plus className="h-4 w-4" /> Add server</button>}
      </div>
      {editing === "" && (
        <section aria-label="New server" className="glass-panel rounded-3xl p-4 sm:p-6">{form(null)}</section>
      )}
      <ErrorNote error={act.error} />
      <ListState query={query} isEmpty={!servers.length} empty={<Notice title="No servers">Nobody can watch until you add one.</Notice>}>
        <ul className="glass-panel rounded-3xl px-4 sm:px-6">
          {servers.map((server) => (
            <li key={server.key} className="border-b border-white/5 py-4 last:border-0" data-testid="server-row">
              {editing === server.key ? form(server) : (
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-4">
                    <Switch
                      checked={server.enabled}
                      label={`Show ${server.name} to viewers`}
                      disabled={act.isPending}
                      onClick={() => act.mutate({ key: server.key, changes: { enabled: !server.enabled } })}
                    />
                    <div className={`min-w-0 ${server.enabled ? "" : "opacity-50"}`}>
                      <p className="truncate font-semibold">{server.name}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {AUDIO[server.category]} · Order {server.priority} · {server.movie_url_template.split("/")[2]}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={server.movie_url_template.replaceAll("{id}", SAMPLE_MOVIE_ID)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-muted-foreground outline-none hover:bg-white/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/70"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Test
                    </a>
                    <SmallButton onClick={() => edit(server.key)}>Edit</SmallButton>
                    <ConfirmButton disabled={act.isPending} confirmLabel="Confirm: delete" onConfirm={() => act.mutate({ key: server.key })}>Delete</ConfirmButton>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </ListState>
    </div>
  );
}
