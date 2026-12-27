import { useState } from "react";
import { Link, useLocation } from "react-router";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, X } from "lucide-react";

import Logo from "../../../layouts/components/Logo";

import { hasEntered } from "../entry";
import TicketLoader from "./TicketLoader";

const EASE = [0.22, 1, 0.36, 1];
// The pieces come apart first and fade once the gap shows.
const TEAR = {
  duration: 0.6,
  ease: [0.5, 0, 0.2, 1],
  opacity: { duration: 0.25, delay: 0.38, ease: "linear" },
};
const WHOLE = { y: 0, rotate: 0, opacity: 1 };
const REST = { y: -16, rotate: 0, opacity: 0 };
const PIECES = {
  account: {
    stub: { y: -70, rotate: -7, opacity: 0 },
    body: { y: 40, rotate: 2, opacity: 0 },
    strip: { y: 40, rotate: 2, opacity: 0 },
  },
  guest: { stub: REST, body: REST, strip: { y: 56, rotate: 7, opacity: 0 } },
};

const stripCls =
  "group flex h-14 w-full items-center justify-center gap-2 rounded-b-[1.75rem] pt-1 text-base font-bold outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary disabled:opacity-60";

/** The tear-off action at the bottom: a link with `to`, otherwise a button. */
function Strip({ label, to, state, back = false, ...button }) {
  const content = (
    <>
      {back && <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />}
      {label}
      {!back && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
    </>
  );
  return to ? (
    <Link to={to} state={state} replace className={stripCls}>{content}</Link>
  ) : (
    <button type="button" className={stripCls} {...button}>{content}</button>
  );
}

/**
 * The cinema ticket every auth page is printed on: a teal stub (`title`,
 * `description`, `stub`), a body (`children`) and a strip with one more way forward.
 * `torn` names the part being torn off, see useTicketExit.
 * While `busy` holds a message, the body is locked and shows it as progress.
 */
export default function Ticket({ title, description, stub, children, strip, torn, busy }) {
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const [cameFromSite] = useState(hasEntered); // decided once, so the X doesn't pop in while leaving
  const canClose = cameFromSite && hasEntered();
  const pieces = PIECES[torn] ?? { stub: WHOLE, body: WHOLE, strip: WHOLE };

  return (
    <main className="relative flex min-h-dvh flex-col px-4 pb-6 sm:px-8 lg:px-12 lg:pb-8">
      <div className="flex items-center justify-between py-3 lg:py-6">
        <Logo className="text-[1.7rem] drop-shadow-[0_1px_10px_rgb(0_0_0/0.8)]" />
        {canClose && (
          <Link
            to={location.state?.from ?? "/"}
            replace
            aria-label="Close"
            className="grid h-11 w-11 place-items-center rounded-full bg-background/85 outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-primary/70"
          >
            <X className="h-5 w-5" />
          </Link>
        )}
      </div>

      {/* Phones: the ticket sits at the bottom, within reach of a thumb. */}
      <motion.div
        initial={{ opacity: 0, y: reduceMotion ? 0 : 48 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: EASE }}
        className="mx-auto mt-auto w-full max-w-[420px] drop-shadow-[0_30px_50px_rgb(0_0_0/0.65)] lg:my-auto lg:mr-[5vw]"
      >
        <motion.section
          animate={pieces.stub}
          transition={TEAR}
          className="ticket-stub relative rounded-t-[1.75rem] bg-primary px-6 pb-8 pt-6 text-primary-foreground sm:px-8 sm:pt-7"
        >
          <h1 className="text-[2.75rem] font-black leading-none tracking-tight sm:text-[3.25rem]">{title}</h1>
          {description && <p className="mt-3 text-sm font-medium leading-relaxed [overflow-wrap:anywhere] sm:text-base">{description}</p>}
          {stub && <div className="mt-5">{stub}</div>}
          <div className="absolute inset-x-6 bottom-0 border-t-[6px] border-dotted border-surface" aria-hidden />
        </motion.section>

        <motion.section animate={pieces.body} transition={TEAR} className="ticket-body relative bg-surface px-6 pb-3 pt-5 sm:px-8">
          <div inert={Boolean(busy)}>{children}</div>
          {/* Always here, so screen readers hear the message when it appears. */}
          <div role="status">{busy && <TicketLoader message={busy} />}</div>
        </motion.section>

        <motion.div animate={pieces.strip} transition={TEAR} className="ticket-strip relative overflow-hidden rounded-b-[1.75rem] bg-surface-2">
          <div className="absolute inset-x-6 top-0 border-t-[6px] border-dotted border-surface" aria-hidden />
          <Strip {...strip} />
        </motion.div>
      </motion.div>
    </main>
  );
}
