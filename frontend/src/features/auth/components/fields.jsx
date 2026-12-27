import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";

import { field, primaryPill } from "../../shared/components/page/styles";

/** A labelled input. `aside` sits opposite the label; `isPassword` adds the show/hide button. */
export function Field({ id, label, hint, aside, isPassword = false, ...input }) {
  const [shown, setShown] = useState(false);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-medium">{label}</label>
        {aside}
      </div>
      <div className="relative">
        <input
          id={id}
          name={id}
          required
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={`${field} ${isPassword ? "pr-12" : ""}`}
          {...input}
          {...(isPassword && { type: shown ? "text" : "password", maxLength: 128 })}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShown((value) => !value)}
            aria-label={shown ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-2xl text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/70"
          >
            {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function FormError({ children }) {
  if (!children) return null;
  return <p role="alert" className="whitespace-pre-line rounded-2xl bg-red-500/10 px-4 py-3 text-sm text-red-300">{children}</p>;
}

export function SubmitButton({ busy, disabled, children, ...button }) {
  return (
    <button type="submit" disabled={busy || disabled} className={`${primaryPill} mt-1 w-full`} {...button}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}
