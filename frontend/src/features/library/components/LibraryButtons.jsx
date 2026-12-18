import { motion } from "framer-motion";
import { Check, Heart, Plus } from "lucide-react";

import { useLibraryToggle } from "../hooks/useLibrary";

/**
 * "My List" (+ / ✓) and "Favourite" (♥) buttons for a title.
 * Guests are sent to sign in; signed-in users toggle instantly.
 */
export default function LibraryButtons({ item, mediaType, className = "" }) {
  const { inWatchlist, inFavourites, isReady, isSaving, toggle } = useLibraryToggle(item, mediaType);
  const base =
    "glass-panel grid h-10 w-10 place-items-center rounded-full transition-colors sm:h-11 sm:w-11 disabled:opacity-60";

  return (
    <div className={`flex items-center gap-2 sm:gap-3 ${className}`}>
      <motion.button
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.95 }}
        onClick={() => toggle("watchlist")}
        disabled={!isReady || isSaving}
        className={`${base} ${inWatchlist ? "text-primary ring-1 ring-primary/40" : ""}`}
        aria-label={inWatchlist ? "Remove from My List" : "Add to My List"}
        aria-pressed={inWatchlist}
        title={inWatchlist ? "In My List" : "Add to My List"}
      >
        {inWatchlist ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
      </motion.button>
      <motion.button
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.95 }}
        onClick={() => toggle("favourites")}
        disabled={!isReady || isSaving}
        className={`${base} ${inFavourites ? "text-red-400 ring-1 ring-red-400/40" : ""}`}
        aria-label={inFavourites ? "Remove from Favourites" : "Add to Favourites"}
        aria-pressed={inFavourites}
        title={inFavourites ? "In Favourites" : "Add to Favourites"}
      >
        <Heart className={`h-4 w-4 ${inFavourites ? "fill-current" : ""}`} />
      </motion.button>
    </div>
  );
}
