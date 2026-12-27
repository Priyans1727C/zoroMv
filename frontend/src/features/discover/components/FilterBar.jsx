import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, SlidersHorizontal, X } from "lucide-react";

import { chip, primaryPill } from "../../shared/components/page/styles";
import { FILTERS, GENRE_OPTIONS } from "../exploreFilters";

const EASE = [0.22, 1, 0.36, 1];
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-primary/70";
const byKey = Object.fromEntries(FILTERS.map((filter) => [filter.key, filter]));
const wide = window.matchMedia("(min-width: 1024px)");
const watchWide = (onChange) => {
  wide.addEventListener("change", onChange);
  return () => wide.removeEventListener("change", onChange);
};

function useWide() {
  return useSyncExternalStore(watchWide, () => wide.matches);
}

/** A dropdown pill. Phones get their own native picker, larger screens a list in the site's style. */
function SelectPill({ filter, value, onChange, align = "left", className = "" }) {
  const isWide = useWide();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const chevron = `h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`;

  useEffect(() => {
    if (open) listRef.current?.querySelector('[aria-selected="true"]')?.focus();
  }, [open]);

  if (!isWide) {
    return (
      <label className={`relative block shrink-0 ${className}`}>
        <span className="sr-only">{filter.label}</span>
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`${chip(Boolean(value))} w-full appearance-none bg-surface pr-9 [color-scheme:dark]`}
        >
          {filter.options.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      </label>
    );
  }

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  };
  const onKeyDown = (event) => {
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === "Escape") {
      event.stopPropagation(); // close this list, not the Filters panel around it
      close();
      return;
    }
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    const items = [...listRef.current.children];
    const at = items.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    items[Math.min(Math.max(to, 0), items.length - 1)].focus();
  };

  return (
    <div className={`relative shrink-0 ${open ? "z-20" : ""} ${className}`} onKeyDown={onKeyDown}>
      {open && <div className="fixed inset-0" onClick={close} />}
      <button
        ref={buttonRef}
        onClick={() => setOpen(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${filter.label}: ${filter.options.find((o) => o.value === value)?.label}`}
        className={`${chip(Boolean(value))} relative w-full justify-between`}
      >
        <span className="truncate">{filter.options.find((o) => o.value === value)?.label}</span>
        <ChevronDown className={chevron} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={filter.label}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: EASE }}
            className={`scroll-hide absolute top-full z-10 mt-2 max-h-64 min-w-full overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-surface-2 p-1.5 shadow-[0_18px_44px_rgb(0_0_0/0.6)] ${align === "right" ? "right-0" : "left-0"}`}
          >
            {filter.options.map((option) => (
              <button
                key={option.value}
                role="option"
                aria-selected={option.value === value}
                tabIndex={-1}
                onClick={() => { onChange(option.value); close(); }}
                className={`flex min-h-10 w-full items-center justify-between gap-6 whitespace-nowrap rounded-xl px-3 text-left text-sm font-medium outline-none transition-colors hover:bg-white/10 focus-visible:bg-white/10 ${
                  option.value === value ? "text-primary" : "text-foreground/90"
                }`}
              >
                {option.label}
                {option.value === value && <Check className="h-4 w-4 shrink-0" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Group({ title, children }) {
  return (
    <div role="group" aria-label={title}>
      <p className="mb-2.5 text-sm font-semibold">{title}</p>
      {children}
    </div>
  );
}

const option = (active) =>
  `min-h-10 rounded-full px-3.5 text-sm font-medium transition-colors lg:min-h-9 ${FOCUS} ${
    active ? "bg-primary text-black" : "bg-white/5 text-foreground/80 hover:bg-white/10 hover:text-foreground"
  }`;

/** Every choice applies at once, so the results behind the panel update as you pick. */
function Choices({ filters, set }) {
  return (
    <div className="space-y-6 lg:space-y-5">
      <Group title="Genre">
        <div className="flex flex-wrap gap-2">
          {GENRE_OPTIONS[filters.type].map(({ value, label }) => (
            <button key={value} onClick={() => set({ genre: filters.genre === value ? "" : value })} aria-pressed={filters.genre === value} className={option(filters.genre === value)}>
              {label}
            </button>
          ))}
        </div>
      </Group>
      <div className="space-y-6 lg:flex lg:items-start lg:justify-between lg:gap-6 lg:space-y-0">
      <Group title="Rating">
        <div className="flex flex-wrap gap-2">
          {byKey.rating.options.map(({ value, label }) => (
            <button key={value} onClick={() => set({ rating: value })} aria-pressed={filters.rating === value} className={option(filters.rating === value)}>
              {value ? label : "Any"}
            </button>
          ))}
        </div>
      </Group>
      <div className="grid grid-cols-2 gap-4 lg:gap-3">
        {["year", "lang"].map((key) => (
          <Group key={key} title={byKey[key].label}>
            <SelectPill filter={byKey[key]} value={filters[key]} onChange={(value) => set({ [key]: value })} />
          </Group>
        ))}
      </div>
      </div>
    </div>
  );
}

/**
 * One row above the results: Filters, what is switched on, and the sort order.
 * The choices open in a panel under the button, or in a bottom sheet on small screens.
 */
export default function FilterBar({ filters, set, clear, noun, sort = byKey.sort }) {
  const [open, setOpen] = useState(false);
  const isWide = useWide();
  const panelId = useId();
  const anchorRef = useRef(null);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);

  const active = [
    { key: "genre", options: GENRE_OPTIONS[filters.type] },
    byKey.rating,
    byKey.year,
    byKey.lang,
  ].flatMap(({ key, options }) => {
    const label = filters[key] && options.find((o) => o.value === filters[key])?.label;
    return label ? [{ key, label: key === "rating" ? `Rated ${label}` : label }] : [];
  });

  useEffect(() => {
    if (!open) return;
    const button = buttonRef.current;
    const onKey = (event) => event.key === "Escape" && setOpen(false);
    const onPointer = (event) => {
      if (!anchorRef.current?.contains(event.target) && !panelRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      button?.focus({ preventScroll: true });
    };
  }, [open]);

  // The page behind the sheet stays still.
  useEffect(() => {
    if (!open || isWide) return;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, [open, isWide]);

  const panel = {
    ref: panelRef,
    id: panelId,
    role: "dialog",
    "aria-label": "Filters",
    tabIndex: -1,
  };
  const clearButton = (
    <button onClick={clear} disabled={!active.length} className={`min-h-10 rounded-full px-3 text-sm font-medium text-primary disabled:text-muted-foreground disabled:opacity-60 ${FOCUS}`}>
      Clear all
    </button>
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div ref={anchorRef} className="relative z-30">
        {/* Clicking away only closes the panel; it doesn't open the title underneath. */}
        {open && isWide && <div data-testid="filter-dismiss" className="fixed inset-0" onClick={() => setOpen(false)} />}
        <button
          ref={buttonRef}
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-haspopup="dialog"
          className={`${chip(open || active.length > 0)} relative`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          Filters
          {active.length > 0 && (
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-xs font-bold text-black">{active.length}</span>
          )}
        </button>

        <AnimatePresence>
          {open && isWide && (
            <motion.div
              {...panel}
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.2, ease: EASE }}
              className="absolute left-0 top-full mt-3 w-[700px] origin-top-left rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_24px_60px_rgb(0_0_0/0.6)] outline-none"
            >
              <Choices filters={filters} set={set} />
              <div className="-mx-6 -mb-4 mt-5 flex justify-end border-t border-white/10 px-4 pt-2">{clearButton}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {active.length > 0 && (
        <div className="scroll-hide order-last -mx-3 flex w-[calc(100%+1.5rem)] gap-2 overflow-x-auto px-3 py-0.5 lg:order-none lg:mx-0 lg:w-auto lg:px-0">
          {active.map(({ key, label }) => (
            <button key={key} onClick={() => set({ [key]: "" })} aria-label={`Remove ${label}`} className={chip(false)}>
              {label} <X className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}

      <SelectPill filter={sort} value={filters.sort} onChange={(value) => set({ sort: value })} align="right" className="ml-auto" />

      {createPortal(
        <AnimatePresence>
          {open && !isWide && (
            <motion.div key="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] bg-black/60" />
          )}
          {open && !isWide && (
            <motion.div
              key="sheet"
              {...panel}
              aria-modal="true"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ duration: 0.32, ease: EASE }}
              className="fixed inset-x-0 bottom-0 z-[81] mx-auto flex max-h-[85dvh] max-w-xl flex-col rounded-t-3xl border-t border-white/10 bg-surface font-app text-foreground outline-none"
            >
              <div className="flex items-center justify-between px-5 pb-2 pt-4">
                <h2 className="text-lg font-bold">Filters</h2>
                <button onClick={() => setOpen(false)} aria-label="Close filters" className={`-mr-2 grid h-11 w-11 place-items-center rounded-full hover:bg-white/5 ${FOCUS}`}>
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="scroll-hide overflow-y-auto overscroll-contain px-5 pb-5 pt-1">
                <Choices filters={filters} set={set} />
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-white/10 px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
                {clearButton}
                <button onClick={() => setOpen(false)} className={primaryPill}>Show {noun}</button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}
