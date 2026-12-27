import { AnimatePresence, motion } from "framer-motion";

import { backdropSources } from "../../../../api/images";
import usePageTitle from "../../hooks/usePageTitle";

const EASE = [0.22, 1, 0.36, 1];

/**
 * The header of every page except Home and Details. Same frame, gradients and
 * type as their hero, only shorter, so moving between pages feels continuous.
 */
export default function PageHero({ title, description, backdropUrl, leading, children, tall = false, pageTitle = title }) {
  usePageTitle(typeof pageTitle === "string" ? pageTitle : undefined);
  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: EASE }}
      className={`relative flex flex-col justify-end overflow-hidden rounded-2xl border border-white/5 bg-surface sm:rounded-[2rem] ${
        tall ? "min-h-[380px] sm:min-h-[400px]" : "min-h-[200px] sm:min-h-[250px]"
      }`}
    >
      <AnimatePresence initial={false}>
        {backdropUrl && (
          <motion.img
            key={backdropUrl}
            {...backdropSources(backdropUrl)}
            src={backdropUrl}
            alt=""
            draggable={false}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8 }}
            className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-[center_25%]"
          />
        )}
      </AnimatePresence>

      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-transparent sm:bg-gradient-to-r sm:from-background sm:via-background/70 sm:to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-background/95 via-background/30 to-transparent sm:from-background/90 sm:via-transparent" />

      <div className="relative flex flex-col gap-4 p-4 pt-20 sm:flex-row sm:items-end sm:gap-6 sm:p-8 lg:p-10">
        {leading}
        <div className="min-w-0 max-w-2xl">
          <h1 className="text-3xl text-balance font-extrabold leading-tight tracking-[-0.01em] [overflow-wrap:anywhere] sm:text-5xl">{title}</h1>
          {description && (
            <p className="mt-2 max-w-md text-sm leading-relaxed text-foreground/80 sm:text-base">{description}</p>
          )}
          {children && <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-6 sm:gap-3">{children}</div>}
        </div>
      </div>
    </motion.section>
  );
}
