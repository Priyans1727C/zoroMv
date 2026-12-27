import { memo, useCallback, useState,useRef,useEffect } from "react";
import { Link } from "react-router";
import { motion, AnimatePresence } from "framer-motion";
import { Check, ChevronLeft, ChevronRight, Play, Share2, X } from "lucide-react";
import { backdropSources } from "../../../api/images";
import LibraryButtons from "../../library/components/LibraryButtons";

const EASE = [0.22, 1, 0.36, 1];

const fade = (delay = 0) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.6, delay, ease: EASE },
});


const CIRCLE_RADIUS = 42;
const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;

const TRAILER_BASE_URL = "https://www.youtube.com/embed/";

/* ─────────────────────────── Hero ─────────────────────────── */

export const HeroCard = memo(function HeroCard({ slide, onTrailerOpen, hasTrailer }) {
  const { movieMeta } = slide;
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) return await navigator.share({ title: slide.title, url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Share sheet closed, or the browser blocked the clipboard.
    }
  };

  return (
    <>
      <div className="pointer-events-none absolute inset-0">
        <img
          {...backdropSources(slide.backdropUrl)}
          src={slide.backdropUrl}
          fetchPriority="high"
          alt={slide.title}
          className="select-none h-full w-full object-cover"
          draggable={false}
        />
      </div>

      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-transparent sm:bg-gradient-to-r sm:from-background sm:via-background/70 sm:to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-background/95 via-background/30 to-transparent sm:from-background/90 sm:via-transparent" />

      <div className="absolute inset-0 flex flex-col justify-between p-4 pb-7 sm:p-8 sm:pb-10 lg:p-10">
        {/* On phones Share sits up here: the button row below is full. */}
        <button onClick={share} aria-label={copied ? "Link copied" : "Share"} className="glass-panel grid h-10 w-10 place-items-center self-end rounded-full sm:invisible">
          {copied ? <Check className="h-4 w-4 text-primary" /> : <Share2 className="h-4 w-4" />}
        </button>

        <div className="max-w-xl">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 }}
            className="mb-2 flex flex-wrap gap-1.5 sm:mb-3 sm:gap-2"
          >
            {slide.genres.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[10px] backdrop-blur-md sm:px-3 sm:py-1 sm:text-xs"
              >
                {tag}
              </span>
            ))}
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.45 }}
            className="text-3xl text-balance font-extrabold leading-tight tracking-[-0.01em] sm:text-5xl lg:text-6xl"
          >
            {slide.title}
          </motion.h1>

          <motion.div
            {...fade(0.5)}
            className="mt-1 flex max-w-md flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground sm:mb-1 sm:text-sm"
          >
            {movieMeta.map((meta) => (
              <span key={meta.label} className="flex items-center gap-1.5">
                <meta.icon
                  className={`h-4 w-4 ${meta.primary ? "fill-primary text-primary" : ""}`}
                />
                {meta.label}
              </span>
            ))}

       
          </motion.div>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.55 }}
            className="mt-2 line-clamp-2 max-w-md text-xs leading-relaxed text-foreground/80 sm:mt-3  sm:text-sm  lg:text-base"
          >
            {slide.overview}
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.7 }}
            className="mt-4 flex flex-wrap items-center gap-2 sm:mt-6 sm:gap-3"
          >
            <Link to={`/watch/${slide.type}/${slide.id}`}>
              <motion.button
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.97 }}
                className="flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-black shadow-lg shadow-white/10 sm:px-6 sm:py-3 sm:text-sm"
              >
                <Play className="h-4 w-4 fill-current" /> Watch Now
              </motion.button>
            </Link>
{hasTrailer && <motion.button
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.97 }}
              onClick={onTrailerOpen}
              className="glass-panel inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold sm:px-6 sm:py-3 sm:text-sm"
            >
              <Play className="h-4 w-4" /> Trailer
            </motion.button>}
            <LibraryButtons item={slide} mediaType={slide.type} />
            <motion.button
              whileHover={{ scale: 1.1 }}
              onClick={share}
              className="glass-panel hidden h-11 w-11 place-items-center rounded-full sm:grid"
              aria-label={copied ? "Link copied" : "Share"}
              title={copied ? "Link copied" : "Share"}
            >
              {copied ? <Check className="h-4 w-4 text-primary" /> : <Share2 className="h-4 w-4" />}
            </motion.button>
          </motion.div>
        </div>
      </div>
    </>
  );
});

/* ─────────────────── Inline Trailer Player ─────────────────── */

const TrailerPlayer = memo(function TrailerPlayer({ title, videoKey, onClose }) {
  return (
    <div className="absolute inset-0 flex flex-col bg-background">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-3 sm:py-4">
        <h2 className="truncate text-sm font-semibold text-foreground sm:text-lg">
          {title} — Official Trailer
        </h2>
        <motion.button
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.95 }}
          onClick={onClose}
          aria-label="Close trailer"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </motion.button>
      </div>
      <div className="flex-1">
        {videoKey ? (
          <iframe
            src={TRAILER_BASE_URL+videoKey}
            title="Official Trailer"
            className="h-full w-full"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <p className="grid h-full place-items-center px-6 text-center text-sm text-muted-foreground">
            No trailer available for this title.
          </p>
        )}
      </div>
    </div>
  );
});

/* ─────────────────── Hero Section (owner) ─────────────────── */

export function HeroSection({ slide ,trailer}) {
  const [trailerOpen, setTrailerOpen] = useState(false);

  const openTrailer = useCallback(() => setTrailerOpen(true), []);
  const closeTrailer = useCallback(() => setTrailerOpen(false), []);

  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: EASE }}
      className="relative h-[440px] overflow-hidden rounded-2xl border border-white/5 sm:h-[500px] sm:rounded-[2rem] lg:h-[560px]"
    >
      <AnimatePresence mode="wait">
        {trailerOpen ? (
          <motion.div
            key="trailer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="absolute inset-0"
          >
            <TrailerPlayer title={slide.title} videoKey={trailer?.key} onClose={closeTrailer} />
          </motion.div>
        ) : (
          <motion.div
            key="hero"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="absolute inset-0"
          >
            <HeroCard slide={slide} onTrailerOpen={openTrailer} hasTrailer={trailer !== null} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

/* ─────────────────────── Synopsis + Score ─────────────────────── */

export const DetailInfoSections = memo(function DetailInfoSections({ slide }) {
  const { overview, stats, userScore, voteCount } = slide;
  const scoreOffset = CIRCLE_CIRCUMFERENCE * (1 - userScore / 100);

  return (
    <section className="grid gap-5 sm:gap-6 lg:grid-cols-3">
      <motion.div {...fade(0.1)} className="glass-panel rounded-3xl p-6 sm:p-8 lg:col-span-2">
        <h2 className="mb-3 text-lg font-bold sm:text-xl">Synopsis</h2>
        <p className="mb-6 text-sm leading-relaxed text-muted-foreground sm:text-base">
          {overview || "No synopsis available."}
        </p>
        <div className="grid grid-cols-2 gap-4 border-t border-border pt-5 md:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.k}>
              <p className="mb-1 text-xs text-muted-foreground">
                {stat.k}
              </p>
              <p className="text-sm font-semibold">{stat.v}</p>
            </div>
          ))}
        </div>
      </motion.div>

      <motion.div {...fade(0.2)} className="glass-panel flex flex-col gap-5 rounded-3xl p-6 sm:p-8">
        <h2 className="text-lg font-bold sm:text-xl">Audience Score</h2>
        <div className="flex flex-1 items-center gap-5">
          <div className="relative h-28 w-28 shrink-0">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
              <circle
                cx="50"
                cy="50"
                r={CIRCLE_RADIUS}
                fill="none"
                stroke="currentColor"
                strokeWidth="8"
                className="text-surface-2"
              />
              <motion.circle
                cx="50"
                cy="50"
                r={CIRCLE_RADIUS}
                fill="none"
                stroke="currentColor"
                strokeWidth="8"
                strokeLinecap="round"
                className="text-primary"
                strokeDasharray={CIRCLE_CIRCUMFERENCE}
                initial={{ strokeDashoffset: CIRCLE_CIRCUMFERENCE }}
                animate={{ strokeDashoffset: scoreOffset }}
                transition={{ duration: 1.4, ease: "easeOut", delay: 0.4 }}
              />
            </svg>
            <div className="absolute inset-0 grid place-items-center text-2xl font-bold">
              {voteCount > 0 ? `${userScore}%` : "–"}
            </div>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {voteCount > 0
              ? <>Average of <span className="font-semibold text-foreground">{voteCount.toLocaleString("en-US")}</span> {voteCount === 1 ? "vote" : "votes"} by TMDB users.</>
              : "No votes on TMDB yet."}
          </p>
        </div>
      </motion.div>
    </section>
  );
});

/* ─────────────────────────── Cast ─────────────────────────── */

export const CastSection = memo(function CastSection({ casts }) {
  const scrollRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkScrollability = () => {
    if (scrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
      setCanScrollLeft(scrollLeft > 0);
      setCanScrollRight(Math.ceil(scrollLeft) < scrollWidth - clientWidth - 2);
    }
  };

  useEffect(() => {
    checkScrollability();
    window.addEventListener('resize', checkScrollability);
    return () => window.removeEventListener('resize', checkScrollability);
  }, [casts]);

  const scroll = (direction) => {
    if (scrollRef.current) {
      const scrollAmount = scrollRef.current.offsetWidth;
      scrollRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth',
      });
    }
  };

  return (
    <motion.section {...fade(0.1)} className="glass-panel rounded-3xl p-6 sm:p-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold sm:text-xl">Top Cast</h2>
        <div className="flex items-center gap-1.5">
          <AnimatePresence mode="popLayout">
            {canScrollLeft && (
              <motion.button
                key="left-btn"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                onClick={() => scroll('left')}
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                aria-label="Previous cast"
                className="grid h-8 w-8 place-items-center rounded-full border border-white/15 bg-white/5 text-foreground transition-all hover:bg-white/10"
              >
                <ChevronLeft className="h-4 w-4" />
              </motion.button>
            )}

            {canScrollRight && (
              <motion.button
                key="right-btn"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                onClick={() => scroll('right')}
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                aria-label="Next cast"
                className="grid h-8 w-8 place-items-center rounded-full border border-white/15 bg-white/5 text-foreground transition-all hover:bg-white/10"
              >
                <ChevronRight className="h-4 w-4" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>

     <div 
  ref={scrollRef} 
  onScroll={checkScrollability} 
  className="scroll-hide flex snap-x snap-mandatory gap-4 overflow-x-auto pb-1 pt-3 -mt-3 lg:gap-5"
>
  {casts.map((member, i) => (
    <motion.div
      key={`${member.name}-${i}`}
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay: Math.min(i, 8) * 0.05, ease: EASE }}
      whileHover={{ y: -6 }}
      className="group flex w-[112px] shrink-0 snap-start flex-col items-center sm:w-[132px]"
    >
      <div className="relative z-10 aspect-square w-[72%] overflow-hidden rounded-full ring-2 ring-white/10 transition-all duration-300 group-hover:ring-primary/50">
        {member.profileImageUrl ? (
          <img src={member.profileImageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <span className="grid h-full place-items-center bg-surface-2 text-xl font-semibold text-muted-foreground">{member.name[0]}</span>
        )}
      </div>

      <div className="glass-panel -mt-3 flex w-full flex-col items-center justify-end rounded-t-[1.75rem] rounded-b-xl px-2 pb-2.5 pt-5 text-center sm:pb-3 sm:pt-6">
        <p className="w-full truncate text-xs font-semibold text-foreground sm:text-sm">
          {member.name}
        </p>
        <p className="w-full truncate text-[11px] text-muted-foreground sm:text-xs">{member.character || member.role}</p>
      </div>
    </motion.div>
  ))}
</div>
    </motion.section>
  );
});