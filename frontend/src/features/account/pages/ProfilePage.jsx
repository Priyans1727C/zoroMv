import { useState } from "react";
import { Link } from "react-router";
import { useDispatch } from "react-redux";
import { Check, Heart, ListPlus, Loader2, Settings } from "lucide-react";

import useAuth from "../../auth/hooks/useAuth";
import { sessionChanged } from "../../auth/store/authSlice";
import SignInPrompt from "../../library/components/SignInPrompt";
import { useLibraryList } from "../../library/hooks/useLibrary";
import { ContinueCard } from "../../shared/components/MediaCards";
import PageHero from "../../shared/components/page/PageHero";
import useAmbientBackdrop from "../../shared/hooks/useAmbientBackdrop";
import { field, ghostPill, primaryPill } from "../../shared/components/page/styles";
import useContinueWatching from "../../shared/hooks/usePlayer";
import Avatar from "../../../layouts/components/Avatar";
import { apiErrorMessage } from "../../../api/client";
import { usernameProblem } from "../../auth/validation";
import { updateProfile } from "../api/accountService";
import { nameOf } from "../profile";

function Stat({ icon: Icon, label, value, to }) {
  return (
    <Link to={to} className="group flex items-center gap-3 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-primary/70">
      <Icon className="h-5 w-5 text-primary" />
      <span className="text-2xl font-black">{value ?? "–"}</span>
      <span className="text-sm text-muted-foreground group-hover:text-foreground">{label}</span>
    </Link>
  );
}

function ContinueRow({ items }) {
  return (
    <section>
      <h2 className="mb-4 text-lg font-bold tracking-tight sm:text-xl lg:text-2xl">Continue watching</h2>
      <div className="scroll-hide -mx-3 flex gap-4 overflow-x-auto px-3 pt-2 sm:-mx-4 sm:px-4 lg:mx-0 lg:px-0">
        {items.map((item, i) => <ContinueCard key={`${item.mediaType}-${item.id}`} item={item} index={i} />)}
      </div>
    </section>
  );
}

function ProfileForm({ user }) {
  const dispatch = useDispatch();
  const [form, setForm] = useState({ username: user.username ?? "", displayName: user.display_name ?? "", avatarUrl: user.avatar_url ?? "" });
  const [state, setState] = useState({ saving: false, error: "", saved: false });

  const usernameChanged = form.username.trim() !== (user.username ?? "");
  const changed =
    usernameChanged || form.displayName.trim() !== (user.display_name ?? "") || form.avatarUrl.trim() !== (user.avatar_url ?? "");

  async function handleSubmit(event) {
    event.preventDefault();
    const problem = usernameChanged ? usernameProblem(form.username) : "";
    if (problem) return setState({ saving: false, error: problem, saved: false });
    setState({ saving: true, error: "", saved: false });
    try {
      const updated = await updateProfile({
        ...(usernameChanged && { username: form.username.trim() }),
        display_name: form.displayName.trim() || null,
        avatar_url: form.avatarUrl.trim() || null,
      });
      dispatch(sessionChanged(updated));
      setForm((prev) => ({ ...prev, username: updated.username ?? "" })); // stored in lowercase
      setState({ saving: false, error: "", saved: true });
    } catch (error) {
      setState({ saving: false, error: apiErrorMessage(error), saved: false });
    }
  }

  const update = (name) => (event) => {
    setForm((prev) => ({ ...prev, [name]: event.target.value }));
    setState((prev) => ({ ...prev, saved: false }));
  };

  return (
    <form onSubmit={handleSubmit} className="glass-panel space-y-5 rounded-3xl p-6 sm:p-8" noValidate>
      <div>
        <h2 className="text-lg font-bold sm:text-xl">{user.username ? "Edit profile" : "Finish your profile"}</h2>
        {!user.username && <p className="mt-1 text-sm text-muted-foreground">Choose a username. People see it next to your comments.</p>}
      </div>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Display name</span>
        <input className={field} value={form.displayName} onChange={update("displayName")} maxLength={40} name="display_name" />
      </label>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Picture link (optional)</span>
        <input className={field} value={form.avatarUrl} onChange={update("avatarUrl")} type="url" inputMode="url" placeholder="https://…" name="avatar_url" aria-describedby="avatar-hint" />
        <span id="avatar-hint" className="block text-xs text-muted-foreground">A direct link to a PNG, JPG, WebP, GIF or AVIF image.</span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Username</span>
          <input className={field} value={form.username} onChange={update("username")} maxLength={30} name="username" autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Email</span>
          <input className={`${field} opacity-60`} value={user.email} readOnly />
        </label>
      </div>

      {state.error && (
        <p role="alert" className="whitespace-pre-line rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-300">{state.error}</p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={!changed || state.saving}
          className={primaryPill}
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
  const watchlist = useLibraryList("watchlist");
  const favourites = useLibraryList("favourites");
  const { items: continueItems } = useContinueWatching();
  const backdropUrl = useAmbientBackdrop(0);

  if (isLoading) return null;

  if (!isAuthenticated) {
    return (
      <SignInPrompt
        title="You're browsing as a guest"
        description="Everything is free to watch. Sign in to keep your list, comments and progress on every device."
        secondary={<Link to="/settings" className={ghostPill}><Settings className="h-4 w-4" /> Settings</Link>}
      />
    );
  }

  const memberSince = new Date(user.created_at).toLocaleDateString(undefined, { year: "numeric", month: "long" });

  return (
    <div className="flex flex-col gap-8 pb-10">
      <PageHero
        pageTitle="Profile"
        title={<span data-testid="profile-name">{nameOf(user)}</span>}
        description={[user.username && `@${user.username}`, user.role === "admin" && "Admin", `Joined ${memberSince}`].filter(Boolean).join(" · ")}
        backdropUrl={backdropUrl}
        leading={<Avatar user={user} className="h-20 w-20 shrink-0 text-2xl sm:h-28 sm:w-28 sm:text-4xl" />}
      />

      <div className="flex flex-wrap gap-x-10 gap-y-4 px-1">
        <Stat icon={ListPlus} label="in My List" value={watchlist.data?.pages[0]?.total} to="/my-list" />
        <Stat icon={Heart} label="favourites" value={favourites.data?.pages[0]?.total} to="/favourites" />
      </div>

      {continueItems.length > 0 && <ContinueRow items={continueItems} />}

      <ProfileForm key={user.id} user={user} />
    </div>
  );
}
