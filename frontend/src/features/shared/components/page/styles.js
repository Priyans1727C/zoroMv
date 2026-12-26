/** Button and field styles shared by every page (taken from the Home hero). */
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-primary/70";

export const primaryPill = `inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-black transition-[transform,opacity] hover:scale-[1.03] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 sm:min-h-12 sm:px-6 ${FOCUS}`;

export const ghostPill = `glass-panel inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors hover:text-primary disabled:pointer-events-none disabled:opacity-60 sm:min-h-12 sm:px-6 ${FOCUS}`;

export const chip = (active) =>
  `inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors ${FOCUS} ${
    active
      ? "border-primary bg-primary/10 text-primary"
      : "border-white/10 bg-white/5 text-foreground/80 hover:border-white/20 hover:text-foreground"
  }`;

// 16px text: smaller inputs make phones zoom in when focused.
export const field =
  "h-12 w-full rounded-2xl border border-white/10 bg-surface-2/50 px-4 text-base text-foreground outline-none transition-colors [color-scheme:dark] placeholder:text-muted-foreground focus:border-primary/60 focus:ring-2 focus:ring-primary/20 sm:text-sm";
