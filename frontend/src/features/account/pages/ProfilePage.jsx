import { useState } from "react";
import { Link } from "react-router";
import { useDispatch } from "react-redux";
import { motion } from "framer-motion";
import { CalendarDays, Check, Heart, ListPlus, Loader2, LogIn, Settings, User } from "lucide-react";

import useAuth from "../../auth/hooks/useAuth";
import { sessionChanged } from "../../auth/store/authSlice";
import { useLibraryList, useRequireSignIn } from "../../library/hooks/useLibrary";
import Avatar from "../../../layouts/components/Avatar";
import { apiErrorMessage } from "../../../api/client";
import { updateProfile } from "../api/accountService";

const inputCls =
  "h-11 w-full rounded-xl bg-surface-2/50 px-4 text-sm outline-none ring-1 ring-white/10 placeholder:text-muted-foreground focus:ring-primary/50";

function Stat({ icon: Icon, label, value, to }) {
  return (
    <Link to={to} className="glass-panel flex items-center gap-3 rounded-2xl px-5 py-4 transition-colors hover:text-primary">
      <Icon className="h-5 w-5 text-primary" />
      <div>
        <p className="text-xl font-bold">{value ?? "–"}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </Link>
  );
}

function ProfileForm({ user }) {
  const dispatch = useDispatch();
  const [form, setForm] = useState({ displayName: user.display_name, avatarUrl: user.avatar_url ?? "" });
  const [state, setState] = useState({ saving: false, error: "", saved: false });

  const changed =
    form.displayName.trim() !== user.display_name || form.avatarUrl.trim() !== (user.avatar_url ?? "");

  async function handleSubmit(event) {
    event.preventDefault();
    setState({ saving: true, error: "", saved: false });
    try {
      const updated = await updateProfile({
        display_name: form.displayName.trim(),
        avatar_url: form.avatarUrl.trim() || null,
      });
      dispatch(sessionChanged(updated));
      setState({ saving: false, error: "", saved: true });
    } catch (error) {
      setState({ saving: false, error: apiErrorMessage(error), saved: false });
    }
  }

  const update = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
    setState((prev) => ({ ...prev, saved: false }));
  };

  return (
    <form onSubmit={handleSubmit} className="glass-panel space-y-4 rounded-3xl p-6 sm:p-8" noValidate>
      <h3 className="text-lg font-semibold">Edit profile</h3>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">Display name</span>
        <input className={inputCls} value={form.displayName} onChange={update("displayName")} maxLength={40} name="display_name" />
      </label>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">Avatar URL (https, optional)</span>
        <input className={inputCls} value={form.avatarUrl} onChange={update("avatarUrl")} placeholder="https://…" name="avatar_url" />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">Username</span>
          <input className={`${inputCls} opacity-60`} value={`@${user.username}`} readOnly />
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">Email</span>
          <input className={`${inputCls} opacity-60`} value={user.email} readOnly />
        </label>
      </div>

      {state.error && (
        <p role="alert" className="whitespace-pre-line rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-300">{state.error}</p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={!changed || state.saving || !form.displayName.trim()}
          className="flex h-11 items-center gap-2 rounded-xl bg-primary px-6 text-sm font-bold text-primary-foreground disabled:opacity-50"
        >
          {state.saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Save profile
        </button>
        {state.saved && (
          <span className="flex items-center gap-1 text-sm text-primary"><Check className="h-4 w-4" /> Saved</span>
        )}
      </div>
    </form>
  );
}

/** /profile: who you are on ZoroMv. Guests get a sign-in prompt. */
export default function ProfilePage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const requireSignIn = useRequireSignIn();
  const watchlist = useLibraryList("watchlist");
  const favourites = useLibraryList("favourites");

  if (isLoading) return null;

  if (!isAuthenticated) {
    return (
      <div className="glass-panel flex flex-col items-center gap-4 rounded-3xl px-6 py-14 text-center">
        <User className="h-8 w-8 text-primary" />
        <div>
          <p className="text-lg font-semibold">You're browsing as a guest</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Everything is free to watch. Sign in to keep your lists, comments and progress on every device.
          </p>
        </div>
        <div className="flex gap-3">
          <button onClick={requireSignIn} className="flex items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground">
            <LogIn className="h-4 w-4" /> Sign in
          </button>
          <Link to="/settings" className="glass-panel flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold hover:text-primary">
            <Settings className="h-4 w-4" /> Settings
          </Link>
        </div>
      </div>
    );
  }

  const memberSince = new Date(user.created_at).toLocaleDateString(undefined, { year: "numeric", month: "long" });

  return (
    <div className="space-y-8">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="glass-panel relative flex flex-col items-center gap-5 overflow-hidden rounded-3xl p-7 text-center sm:flex-row sm:p-9 sm:text-left"
      >
        <div className="absolute -right-16 -top-16 h-52 w-52 rounded-full bg-primary/15 blur-3xl" />
        <Avatar user={user} className="h-24 w-24 text-3xl" />
        <div className="min-w-0">
          <h2 className="truncate font-display text-3xl font-extrabold tracking-tight" data-testid="profile-name">{user.display_name}</h2>
          <p className="text-sm text-muted-foreground">@{user.username}{user.role === "admin" && " · Admin"}</p>
          <p className="mt-2 flex items-center justify-center gap-1.5 text-xs text-muted-foreground sm:justify-start">
            <CalendarDays className="h-3.5 w-3.5" /> Member since {memberSince}
          </p>
        </div>
      </motion.div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Stat icon={ListPlus} label="In My List" value={watchlist.data?.pages[0]?.total} to="/my-list" />
        <Stat icon={Heart} label="Favourites" value={favourites.data?.pages[0]?.total} to="/favourites" />
      </div>

      <ProfileForm key={user.id} user={user} />
    </div>
  );
}
