import { useState } from "react";
import { motion } from "framer-motion";
import { Film, Star, Play, Plus, Check, Loader2 } from "lucide-react";
import { useLibraryToggle } from "../../library/hooks/useLibrary";
import { Link } from "react-router";

function getPlaceholderGradient(title) {
  const hues = [175, 200, 240, 280, 320, 40, 80, 120, 160, 200, 220, 260];
  const hue = hues[(title?.length || 0) % hues.length];
  return `linear-gradient(135deg, hsl(${hue}, 50%, 12%), hsl(${(hue + 40) % 360}, 40%, 6%))`;
}

function CardImage({ src, alt, aspectRatio, className = "" }) {
  const [error, setError] = useState(false);

  if (error) {
    return (
      <div
        className={`w-full flex items-center justify-center ${className}`}
        style={{ aspectRatio, background: getPlaceholderGradient(alt) }}
      >
        <Film className="h-8 w-8 text-white/20" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={`w-full object-cover ${className}`}
      style={{ aspectRatio }}
      onError={() => setError(true)}
      loading="lazy"
    />
  );
}





/* ─── Continue Watching Card ───
   Only a poster is stored for watched titles, so it is shown whole beside the text. */
export function ContinueCard({ item }) {
  const meta = [item.mediaType === "tv" ? "Series" : "Movie", item.year].filter(Boolean).join(" · ");
  return (
    <Link
      to={`/watch/${item.mediaType}/${item.id}`}
      className="glass-panel group flex w-[290px] shrink-0 items-center gap-4 rounded-2xl p-3 outline-none transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/70 sm:w-[330px]"
    >
      <div className="w-[72px] shrink-0 overflow-hidden rounded-xl bg-surface-2">
        <CardImage src={item.posterUrl} alt="" aspectRatio="2/3" className="transition-transform duration-500 group-hover:scale-105" />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug">{item.title}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{meta}</p>
        {item.mediaType === "tv" && item.season && (
          <p className="mt-2 text-xs font-medium text-foreground/80">Season {item.season}, episode {item.episode}</p>
        )}
        {item.progress > 0 && (
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-primary" style={{ width: `${Math.min(item.progress, 100)}%` }} />
          </div>
        )}
      </div>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/5 transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
        <Play className="h-4 w-4 fill-current" />
      </span>
    </Link>
  );
}


/* ─── Numbered Card (Top-10 style with bottom-left corner notch + badge) ─── */
export function NumberedCard({ item, index = 0 }) {
  // Sizing constants used by the notch geometry — the corner radius that
  // makes the whole notch/badge look like one continuous shape is derived
  // from the badge diameter, exactly like the original component.
  const gap = 6;
  const badgeSize = 58;
  const roundCard = badgeSize / 2 + gap / 2; // 32px
  const roundCardPx = `${roundCard}px`;

  // The two seam corner-caps are painted with a radial-gradient that leaves
  // a quarter-disk transparent so the card's own background image shows
  // through naturally — no need to duplicate the image on the seams.
  // The gradient color is a CSS variable so it stays in sync with the theme.
  const seamStyle = {
    position: "absolute",
    width: roundCardPx,
    height: roundCardPx,
    zIndex: 2,
    display: "block",
    pointerEvents: "none",
    border: "none",
    outline: "none",
    boxShadow: "none",
    background: `radial-gradient(circle at top right, transparent ${
      roundCard - 1
    }px, var(--color-background) ${roundCard}px)`,
    WebkitBackfaceVisibility: "hidden",
    backfaceVisibility: "hidden",
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ delay: index * 0.05, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -10 }}
      className="group relative w-[180px] shrink-0 cursor-pointer sm:w-[220px] lg:w-[260px]"
    >
      <div
        className="relative overflow-hidden bg-surface "
        style={{ borderRadius: roundCardPx }}
      >
        <CardImage
          src={item.posterUrl}
          alt={item.title}
          aspectRatio="2/3"
          className="transition-transform duration-700 ease-out group-hover:scale-110"
        />

        {/* Base bottom-fade so title/badge always read clearly */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />

        {/* Hover overlay */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

        {Number(item.rating) > 0 && (
          <span className="absolute left-3 top-3 z-10 flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
            <Star className="h-2.5 w-2.5 fill-primary text-primary" />
            {item.rating}
          </span>
        )}

        {/* The whole card opens the title; the play button is for mouse users. */}
        <Link
          to={`/find/${item.type}/${item.id}`}
          aria-label={`${item.rank ?? index + 1}. ${item.title}`}
          className="absolute inset-0 z-30 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
          style={{ borderRadius: roundCardPx }}
        />
        <Link
          to={`/watch/${item.type}/${item.id}`}
          aria-label={`Play ${item.title}`}
          className="absolute left-1/2 top-1/2 z-40 hidden h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-primary text-primary-foreground opacity-0 shadow-xl shadow-primary/25 transition-[opacity,scale] duration-300 hover:scale-110 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:grid"
        >
          <Play className="h-5 w-5 fill-current" />
        </Link>

        {/* Title strip pinned above the notch (right side) */}
       <div className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-end p-3 pl-[76px]">
  <div className="min-w-0 text-right">
    <h4
      title={item.title}
      className="truncate text-[13px] font-bold leading-tight text-foreground drop-shadow-md sm:text-sm"
    >
      {item.title}
    </h4>

  </div>
</div>

        {/* ── BOTTOM-LEFT CORNER NOTCH ── */}
        <div
          className="absolute left-0 bottom-0 z-20 flex flex-row items-center justify-center bg-background"
          style={{
            borderTopRightRadius: roundCardPx,
            paddingTop: gap,
            paddingRight: gap,
            border: "none",
            outline: "none",
            boxShadow: "none",
            WebkitBackfaceVisibility: "hidden",
            backfaceVisibility: "hidden",
            transform: "translateZ(0)",
          }}
        >
          {/* Top-left seam corner-cap */}
          <span
            style={{
              ...seamStyle,
              bottom: "100%",
              left: 0,
              transform: "translateY(1px) translateZ(0)",
            }}
          />

          {/* Bottom-right seam corner-cap */}
          <span
            style={{
              ...seamStyle,
              left: "100%",
              bottom: 0,
              transform: "translateX(-1px) translateZ(0)",
            }}
          />

          {/* Number badge */}
          <div
            className="grid place-items-center rounded-full bg-white/[0.06] text-foreground transition-all duration-300 group-hover:bg-primary group-hover:text-primary-foreground"
            style={{
              width: badgeSize,
              minWidth: badgeSize,
              maxWidth: badgeSize,
              height: badgeSize,
              minHeight: badgeSize,
              maxHeight: badgeSize,
              fontSize: Math.round(badgeSize * 0.42),
              fontWeight: 800,
              letterSpacing: "-0.02em",
              border: "none",
              outline: "none",
              userSelect: "none",
              boxShadow:
                "rgba(0,0,0,0.02) 0px 1px 3px 0px, rgba(255,255,255,0.06) 0px 0px 0px 1px, rgba(0,0,0,0.35) 0px 4px 10px 0px",
            }}
          >
            {item.rank ?? index + 1}
          </div>
        </div>
      </div>

    </motion.div>
  );
}


/* ─── "+" on poster cards: toggle My List (guests are sent to sign in) ─── */
export function QuickAddButton({ item }) {
  const canSave = item.type === "movie" || item.type === "tv";
  const { inWatchlist, isSaving, error, toggle } = useLibraryToggle(item, canSave ? item.type : null);

  return (
    <button
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (canSave) toggle("watchlist");
      }}
      disabled={isSaving || !canSave}
      aria-pressed={inWatchlist}
      aria-label={inWatchlist ? "Remove from My List" : "Add to My List"}
      title={error ? "Couldn't save. Try again." : inWatchlist ? "In My List (click to remove)" : "Add to My List"}
      data-testid="quick-add"
      className={`grid h-8 w-8 place-items-center rounded-full backdrop-blur-md transition-colors ${
        inWatchlist ? "bg-primary text-primary-foreground" : error ? "bg-red-500/70 text-white" : "bg-white/10 text-white hover:bg-white/20"
      }`}
    >
      {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : inWatchlist ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
    </button>
  );
}
