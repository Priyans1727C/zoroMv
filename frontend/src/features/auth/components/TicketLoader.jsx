import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

const SLOW_AFTER_MS = 5000; // a sleeping server can take most of a minute to answer
const HOLES = [0, 60, 120, 180, 240, 300];

/** Covers the ticket's body while something is happening: a turning film reel and what it is. */
export default function TicketLoader({ message }) {
  const reduceMotion = useReducedMotion();
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setIsSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(id);
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-surface px-8 text-center"
    >
      <motion.svg
        viewBox="0 0 48 48"
        className="h-12 w-12 text-primary"
        animate={reduceMotion ? undefined : { rotate: 360 }}
        transition={{ duration: 1.8, ease: "linear", repeat: Infinity }}
        aria-hidden
      >
        <circle cx="24" cy="24" r="22" fill="none" stroke="currentColor" strokeWidth="3" />
        <circle cx="24" cy="24" r="3.5" fill="currentColor" />
        {HOLES.map((angle) => (
          <circle key={angle} cx="24" cy="11.5" r="5.5" fill="currentColor" transform={`rotate(${angle} 24 24)`} />
        ))}
      </motion.svg>
      <p className="text-base font-bold">{message}</p>
      {isSlow && <p className="text-sm text-muted-foreground">Still working. This can take up to a minute.</p>}
    </motion.div>
  );
}
