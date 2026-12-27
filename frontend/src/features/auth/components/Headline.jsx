import { motion, useReducedMotion } from "framer-motion";

const EASE = [0.22, 1, 0.36, 1];

/**
 * Text over the poster wall, beside the ticket. Desktop only: on smaller screens the
 * ticket needs the room. It shares the ticket's font, entrance and centre line (30px below
 * the middle, because of the header), and stays white so the ticket is the one teal block.
 */
export default function Headline() {
  const reduceMotion = useReducedMotion();

  return (
    <div className="pointer-events-none fixed inset-0 hidden lg:block">
      {/* A dark band behind the words; the posters above and below it stay bright. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_54%_36%_at_18%_calc(50%+30px),color-mix(in_srgb,var(--color-background)_84%,transparent)_35%,color-mix(in_srgb,var(--color-background)_55%,transparent)_70%,transparent)]" />
      {/* 420px + 5vw + 3rem is the ticket and its right margin (see Ticket). */}
      <div className="absolute inset-y-0 left-12 right-[calc(420px+5vw+3rem)] flex items-center pr-10 pt-[60px] xl:pr-16">
        <motion.div
          data-auth-headline
          initial={{ opacity: 0, y: reduceMotion ? 0 : 48 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: EASE }}
        >
          <p className="text-balance text-[length:clamp(3.25rem,5.2vw,6.5rem)] font-black leading-[1.02] tracking-tight">
            What are we watching tonight?
          </p>
          <p className="mt-5 max-w-[30rem] text-lg leading-relaxed text-foreground/80 xl:text-xl">
            Find a movie, a series or your next anime. Save it for later, or start now.
          </p>
        </motion.div>
      </div>
    </div>
  );
}
