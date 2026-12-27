import { Link } from "react-router";
import { motion } from "framer-motion";
import { ChevronDown, Film, Loader2, Play, RotateCw, Star } from "lucide-react";

import { apiErrorMessage } from "../../../../api/client";
import { LazyImage, Skeleton } from "../LazyLoading";
import { QuickAddButton } from "../MediaCards";
import { ghostPill } from "./styles";

const GRID = "grid grid-cols-2 gap-x-4 gap-y-7 min-[520px]:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 sm:gap-x-5";

/**
 * Home's poster card, sized by its grid column. The whole card opens the title.
 * `action` replaces the "+" button (My List uses it for "remove") and stays
 * visible on touch screens.
 */
export function TitleCard({ item, action }) {
  const rating = Number(item.rating) > 0 ? Number(item.rating).toFixed(1) : null;
  const meta = [item.year, (item.genres ?? []).slice(0, 2).join(" / ")].filter(Boolean);

  return (
    <motion.article
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-20px" }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="group relative min-w-0"
      data-testid="title-card"
    >
      <div className="relative aspect-[2/3] overflow-hidden rounded-2xl border border-white/[0.04] bg-surface shadow-lg shadow-black/20 transition-transform duration-300 ease-out group-hover:-translate-y-2">
        {item.posterUrl ? (
          <LazyImage
            src={item.posterUrl}
            alt=""
            aspectRatio="2/3"
            className="transition-transform duration-700 ease-out group-hover:scale-110"
          />
        ) : (
          <div className="grid h-full place-items-center bg-surface-2">
            <Film className="h-8 w-8 text-white/20" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

        {rating && (
          <span className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
            <Star className="h-2.5 w-2.5 fill-primary text-primary" />
            {rating}
          </span>
        )}

        <Link
          to={`/find/${item.type}/${item.id}`}
          aria-label={item.title}
          className="absolute inset-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        />

        {/* Hover only: on touch, invisible buttons would swallow taps meant for the card. */}
        <div className="absolute inset-x-0 bottom-0 hidden translate-y-3 items-center justify-between p-3 opacity-0 transition-all duration-300 focus-within:translate-y-0 focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100 [@media(hover:hover)]:flex">
          <Link
            to={`/watch/${item.type}/${item.id}`}
            className="flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-lg"
          >
            <Play className="h-3 w-3 fill-current" /> Play
          </Link>
          {!action && <QuickAddButton item={item} />}
        </div>
        {action && <div className="absolute right-2 top-2">{action}</div>}
      </div>

      <div className="mt-3 px-1">
        <h3 className="truncate text-sm font-semibold text-foreground/90">{item.title}</h3>
        <p className="mt-1 truncate text-xs text-muted-foreground">{meta.join(" · ")}</p>
      </div>
    </motion.article>
  );
}

export function GridSkeleton({ count = 10 }) {
  return (
    <div className={GRID} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>
          <Skeleton className="aspect-[2/3]" rounded="rounded-2xl" />
          <Skeleton className="mt-3 h-3.5 w-3/4" rounded="rounded-full" />
          <Skeleton className="mt-2 h-3 w-1/2" rounded="rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Message for an empty list or a failed request, with an optional way forward. */
export function Notice({ title, children, action }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-14 text-center" role="status">
      <p className="text-lg font-bold">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Loading, error, empty and "load more" states around a poster grid. `query` is an infinite query. */
export default function TitleGrid({ query, items, empty, renderAction }) {
  if (query.isPending) return <GridSkeleton />;
  if (query.isError && !items.length) {
    return (
      <Notice
        title="Couldn't load titles"
        action={<button onClick={() => query.refetch()} className={ghostPill}><RotateCw className="h-4 w-4" /> Try again</button>}
      >
        {apiErrorMessage(query.error)}
      </Notice>
    );
  }

  return (
    <div className="space-y-8">
      {items.length ? (
        <div className={GRID}>
          {items.map((item) => (
            <TitleCard key={`${item.type}-${item.id}`} item={item} action={renderAction?.(item)} />
          ))}
        </div>
      ) : (
        empty
      )}

      {query.hasNextPage && (
        <div className="flex flex-col items-center gap-2 pb-4">
          <button onClick={() => query.fetchNextPage()} disabled={query.isFetchingNextPage} className={ghostPill}>
            {query.isFetchingNextPage ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronDown className="h-4 w-4" />}
            {query.isFetchNextPageError ? "Couldn't load more. Try again" : "Load more"}
          </button>
        </div>
      )}
    </div>
  );
}
