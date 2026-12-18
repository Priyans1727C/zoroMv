import { useState } from "react";
import { Link } from "react-router";
import { motion } from "framer-motion";
import { ChevronDown, Heart, ListPlus, Loader2, LogIn, X } from "lucide-react";

import useAuth from "../../auth/hooks/useAuth";
import { PosterCard } from "../../shared/components/MediaCards";
import { LISTS } from "../api/libraryService";
import { useLibraryList, useLibraryRemove, useRequireSignIn } from "../hooks/useLibrary";
import { apiErrorMessage } from "../../../api/client";

const FILTERS = [
  { value: undefined, label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "Series" },
];

/** /my-list and /favourites. Guests get a sign-in prompt instead of the list. */
export default function LibraryPage({ list }) {
  const meta = LISTS[list];
  const Icon = list === "favourites" ? Heart : ListPlus;
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const requireSignIn = useRequireSignIn();
  const [mediaType, setMediaType] = useState(undefined);

  const query = useLibraryList(list, mediaType);
  const remove = useLibraryRemove(list);
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const total = query.data?.pages[0]?.total ?? 0;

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
          <Icon className="h-3.5 w-3.5" /> Library
        </p>
        <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{meta.label}</h2>
        <p className="mt-2 max-w-lg text-sm text-muted-foreground">
          {list === "favourites"
            ? "Titles you loved, all in one place."
            : "Movies and series you want to watch next."}
          {isAuthenticated && total > 0 && ` ${total} title${total === 1 ? "" : "s"}.`}
        </p>
      </motion.div>

      {authLoading ? null : !isAuthenticated ? (
        <div className="glass-panel flex flex-col items-center gap-4 rounded-3xl px-6 py-14 text-center">
          <Icon className="h-8 w-8 text-primary" />
          <div>
            <p className="text-lg font-semibold">Sign in to save titles</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Watching is free without an account. Sign in to keep {meta.label} on every device.
            </p>
          </div>
          <button
            onClick={requireSignIn}
            className="flex items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground"
          >
            <LogIn className="h-4 w-4" /> Sign in
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            {FILTERS.map((f) => (
              <button
                key={f.label}
                onClick={() => setMediaType(f.value)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                  mediaType === f.value ? "bg-primary text-primary-foreground" : "glass-panel text-foreground/80 hover:text-primary"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {query.isError && (
            <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300">{apiErrorMessage(query.error)}</p>
          )}
          {remove.isError && (
            <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300">{apiErrorMessage(remove.error)}</p>
          )}

          {query.isLoading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground">
              Nothing here yet.{" "}
              <Link to="/" className="font-semibold text-primary">Find something to add</Link>
            </div>
          ) : (
            <div className="grid w-full grid-cols-2 justify-items-center gap-x-4 gap-y-6 sm:grid-cols-3 xl:grid-cols-5">
              {items.map((item, i) => (
                <div key={`${item.type}-${item.id}`} className="relative w-full max-w-[220px]" data-testid="library-item">
                  <PosterCard item={item} index={i} />
                  <button
                    onClick={() => remove.mutate({ mediaType: item.type, id: item.id })}
                    disabled={remove.isPending}
                    className="absolute right-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-red-500/80"
                    aria-label={`Remove ${item.title} from ${meta.label}`}
                    title={`Remove from ${meta.label}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {query.hasNextPage && (
            <div className="flex justify-center pb-4">
              <button
                onClick={() => query.fetchNextPage()}
                disabled={query.isFetchingNextPage}
                className="glass-panel flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold hover:text-primary"
              >
                {query.isFetchingNextPage ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronDown className="h-4 w-4" />}
                Load more
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
