import { useEffect, useId, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCw, Search, X } from "lucide-react";

import { apiErrorMessage } from "../../../api/client";
import { Skeleton } from "../../shared/components/LazyLoading";
import { Notice } from "../../shared/components/page/TitleGrid";
import { field, ghostPill } from "../../shared/components/page/styles";

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-primary/70";
const TONES = {
  plain: "bg-white/5 hover:bg-white/10",
  danger: "bg-red-500/10 text-red-300 hover:bg-red-500/20",
  armed: "bg-red-500 text-white hover:bg-red-400",
};

export function SmallButton({ tone = "plain", className = "", ...props }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 ${TONES[tone]} ${FOCUS} ${className}`}
      {...props}
    />
  );
}

/** Asks once more before acting: the first press arms it, leaving it disarms it. */
export function ConfirmButton({ children, confirmLabel, onConfirm, tone = "danger", ...props }) {
  const [armed, setArmed] = useState(false);
  return (
    <SmallButton
      {...props}
      tone={armed ? "armed" : tone}
      onBlur={() => setArmed(false)}
      onKeyDown={(event) => event.key === "Escape" && setArmed(false)}
      onClick={(event) => {
        event.currentTarget.focus(); // Safari doesn't focus pressed buttons, and blur is what disarms it
        if (armed) onConfirm();
        setArmed(!armed);
      }}
    >
      {armed ? confirmLabel : children}
    </SmallButton>
  );
}

export function Badge({ tone = "plain", children }) {
  const color = { plain: "bg-white/10 text-foreground/80", primary: "bg-primary/15 text-primary", danger: "bg-red-500/15 text-red-300" }[tone];
  return <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${color}`}>{children}</span>;
}

/** Calls `onSearch` shortly after typing stops. */
export function SearchBox({ label, onSearch }) {
  const [text, setText] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => onSearch(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text, onSearch]);

  return (
    <div className="relative w-full sm:max-w-sm">
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        value={text}
        maxLength={100}
        onChange={(event) => setText(event.target.value)}
        aria-label={label}
        placeholder={label}
        className={`${field} pl-11 pr-11`}
      />
      {text && (
        <button type="button" aria-label="Clear search" onClick={() => setText("")} className={`absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:text-foreground ${FOCUS}`}>
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** `children` gets the id that ties the label to the input. */
export function Field({ label, hint, children }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      {children(id)}
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ErrorNote({ error }) {
  if (!error) return null;
  return <p role="alert" className="whitespace-pre-line rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300">{apiErrorMessage(error)}</p>;
}

/** Loading, failed and empty states of a list; `children` once there is something to show. */
export function ListState({ query, isEmpty, empty, children }) {
  if (query.isPending) {
    return (
      <div className="space-y-3" aria-hidden>
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" rounded="rounded-2xl" />)}
      </div>
    );
  }
  if (query.isError && !query.data) {
    return (
      <Notice title="Couldn't load this" action={<button onClick={() => query.refetch()} className={ghostPill}><RotateCw className="h-4 w-4" /> Try again</button>}>
        {apiErrorMessage(query.error)}
      </Notice>
    );
  }
  return isEmpty ? empty : children;
}

export function Pager({ data, onPage }) {
  if (!data || data.total_pages < 2) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-center gap-4 pt-2 text-sm text-muted-foreground">
      <SmallButton aria-label="Previous page" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}><ChevronLeft className="h-4 w-4" /></SmallButton>
      <span className="tabular-nums">Page {data.page} of {data.total_pages}</span>
      <SmallButton aria-label="Next page" disabled={data.page >= data.total_pages} onClick={() => onPage(data.page + 1)}><ChevronRight className="h-4 w-4" /></SmallButton>
    </nav>
  );
}
