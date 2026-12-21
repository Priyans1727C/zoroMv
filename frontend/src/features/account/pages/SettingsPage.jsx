import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Check, KeyRound, Loader2, LogOut, MonitorPlay, Settings, ShieldAlert } from "lucide-react";

import useAuth from "../../auth/hooks/useAuth";
import { changePassword, logoutEverywhere } from "../../auth/api/authService";
import { fetchServers } from "../../shared/api/streamingService";
import { apiErrorMessage } from "../../../api/client";
import usePreferences from "../hooks/usePreferences";

const inputCls =
  "h-11 w-full rounded-xl bg-surface-2/50 px-4 text-sm outline-none ring-1 ring-white/10 placeholder:text-muted-foreground focus:ring-primary/50";

const LANGUAGES = [
  { value: "en-US", label: "English" },
  { value: "hi-IN", label: "हिन्दी (Hindi)" },
  { value: "es-ES", label: "Español" },
  { value: "fr-FR", label: "Français" },
  { value: "de-DE", label: "Deutsch" },
  { value: "ja-JP", label: "日本語" },
];

function Section({ icon: Icon, title, description, children }) {
  return (
    <section className="glass-panel space-y-5 rounded-3xl p-6 sm:p-8">
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-lg font-semibold">{title}</h3>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Row({ label, hint, children }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="sm:w-64">{children}</div>
    </div>
  );
}

function Segmented({ value, options, onChange, name }) {
  return (
    <div className="flex rounded-xl bg-surface-2/50 p-1 ring-1 ring-white/10" role="radiogroup" aria-label={name}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${
            value === option.value ? "bg-primary text-primary-foreground" : "text-foreground/70 hover:text-foreground"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function PlaybackSettings() {
  const { preferences, update, isLoading, isSaving, error, isAccount } = usePreferences();
  const [saved, setSaved] = useState(false);
  const servers = useQuery({ queryKey: ["streaming", "servers", "all"], queryFn: fetchServers, staleTime: 5 * 60_000 });

  const save = async (changes) => {
    setSaved(false);
    try {
      await update(changes);
      setSaved(true);
    } catch {
      // `error` from the hook shows the message.
    }
  };

  return (
    <Section
      icon={MonitorPlay}
      title="Playback"
      description={isAccount ? "Saved to your account." : "Saved in this browser. Sign in to keep them on every device."}
    >
      {isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      ) : (
        <div className="space-y-5" data-testid="playback-settings">
          <Row label="Default server" hint="Tried first when a title starts.">
            <select
              name="default_server"
              className={inputCls}
              value={preferences.default_server ?? ""}
              onChange={(e) => save({ default_server: e.target.value || null })}
            >
              <option value="">Automatic (fastest first)</option>
              {(servers.data ?? []).map((server) => (
                <option key={server.key} value={server.key}>
                  {server.name} · {server.category.toUpperCase()}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Audio" hint="Which server tab the player opens on.">
            <Segmented
              name="Preferred audio"
              value={preferences.preferred_audio}
              onChange={(value) => save({ preferred_audio: value })}
              options={[{ value: "sub", label: "SUB" }, { value: "dub", label: "DUB" }]}
            />
          </Row>
          <Row label="Autoplay next episode" hint="When the server supports it.">
            <Segmented
              name="Autoplay next episode"
              value={preferences.autoplay_next_episode}
              onChange={(value) => save({ autoplay_next_episode: value })}
              options={[{ value: true, label: "On" }, { value: false, label: "Off" }]}
            />
          </Row>
          <Row label="Language">
            <select name="language" className={inputCls} value={preferences.language} onChange={(e) => save({ language: e.target.value })}>
              {LANGUAGES.map((language) => (
                <option key={language.value} value={language.value}>{language.label}</option>
              ))}
            </select>
          </Row>

          <p className="h-4 text-xs" aria-live="polite">
            {isSaving ? (
              <span className="text-muted-foreground">Saving…</span>
            ) : error ? (
              <span className="text-red-300">{apiErrorMessage(error)}</span>
            ) : saved ? (
              <span className="flex items-center gap-1 text-primary"><Check className="h-3.5 w-3.5" /> Saved</span>
            ) : null}
          </p>
        </div>
      )}
    </Section>
  );
}

function SecuritySettings() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [state, setState] = useState({ busy: false, error: "", done: false });
  const [confirmAll, setConfirmAll] = useState(false);

  const update = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));
  const mismatch = form.confirm && form.next !== form.confirm;

  async function handleChange(event) {
    event.preventDefault();
    if (form.next !== form.confirm) return;
    setState({ busy: true, error: "", done: false });
    try {
      await changePassword({ currentPassword: form.current, newPassword: form.next });
      setForm({ current: "", next: "", confirm: "" });
      setState({ busy: false, error: "", done: true });
    } catch (error) {
      setState({ busy: false, error: apiErrorMessage(error), done: false });
    }
  }

  async function handleLogoutAll() {
    await logoutEverywhere().catch(() => {});
    queryClient.removeQueries({ queryKey: ["history"] });
    navigate("/login");
  }

  return (
    <Section icon={ShieldAlert} title="Security" description="Changing your password signs out every other device.">
      <form onSubmit={handleChange} className="space-y-3" noValidate data-testid="password-form">
        <input className={inputCls} type="password" name="current_password" autoComplete="current-password" placeholder="Current password" value={form.current} onChange={update("current")} />
        <input className={inputCls} type="password" name="new_password" autoComplete="new-password" placeholder="New password (at least 8 characters)" value={form.next} onChange={update("next")} />
        <input className={inputCls} type="password" name="confirm_password" autoComplete="new-password" placeholder="Repeat new password" value={form.confirm} onChange={update("confirm")} />
        {mismatch && <p className="text-xs text-red-300">The new passwords don't match.</p>}
        {state.error && <p role="alert" className="whitespace-pre-line rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-300">{state.error}</p>}
        {state.done && (
          <p className="flex items-center gap-1 text-sm text-primary"><Check className="h-4 w-4" /> Password changed. Other devices were signed out.</p>
        )}
        <button
          type="submit"
          disabled={state.busy || !form.current || !form.next || mismatch}
          className="flex h-11 items-center gap-2 rounded-xl bg-primary px-6 text-sm font-bold text-primary-foreground disabled:opacity-50"
        >
          {state.busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
          Change password
        </button>
      </form>

      <div className="h-px bg-white/10" />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium">Log out everywhere</p>
          <p className="text-xs text-muted-foreground">Ends every session, including this one.</p>
        </div>
        {confirmAll ? (
          <div className="flex gap-2">
            <button onClick={() => setConfirmAll(false)} className="rounded-xl px-4 py-2 text-sm hover:bg-white/5">Cancel</button>
            <button onClick={handleLogoutAll} className="flex items-center gap-2 rounded-xl bg-red-500/80 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500">
              <LogOut className="h-4 w-4" /> Yes, log out all devices
            </button>
          </div>
        ) : (
          <button onClick={() => setConfirmAll(true)} className="flex items-center gap-2 rounded-xl bg-red-500/10 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/20">
            <LogOut className="h-4 w-4" /> Log out everywhere
          </button>
        )}
      </div>
    </Section>
  );
}

/** /settings: playback preferences for everyone, account security when signed in. */
export default function SettingsPage() {
  const { isAuthenticated, isLoading } = useAuth();

  return (
    <div className="space-y-8">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="glass-panel relative overflow-hidden rounded-3xl p-7 sm:p-9"
      >
        <div className="absolute -right-16 -top-16 h-52 w-52 rounded-full bg-primary/15 blur-3xl" />
        <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-primary">
          <Settings className="h-3.5 w-3.5" /> Settings
        </p>
        <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Your preferences</h2>
      </motion.div>

      <PlaybackSettings />

      {!isLoading &&
        (isAuthenticated ? (
          <SecuritySettings />
        ) : (
          <p className="text-center text-sm text-muted-foreground">
            <Link to="/login" className="font-semibold text-primary">Sign in</Link> to manage your password and devices.
          </p>
        ))}
    </div>
  );
}
