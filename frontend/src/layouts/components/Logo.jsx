import { useId } from "react";

/** The ZoroMv mark: a play button cut by a Z. It takes the text colour. */
export function LogoMark({ className = "h-8 w-8" }) {
  const id = useId();
  return (
    <svg viewBox="5 3 58 58" className={`shrink-0 text-primary ${className}`} aria-hidden="true">
      <mask id={id}>
        <path fill="#fff" stroke="#fff" strokeWidth="10" strokeLinejoin="round" d="M14 10 56 32 14 54Z" />
        <path fill="#000" d="M-9 18.5H50L26 39H73V45.5H7L31 25H-9Z" />
      </mask>
      <path fill="currentColor" mask={`url(#${id})`} d="M0 0h64v64H0z" />
    </svg>
  );
}

/** Mark and name. Size it with a text class: the mark scales with the text. */
export default function Logo({ className = "text-2xl" }) {
  return (
    <span className={`inline-flex items-center gap-[0.35em] font-app font-extrabold leading-none tracking-[-0.01em] ${className}`}>
      <LogoMark className="h-[1.3em] w-[1.3em]" />
      <span><span className="text-primary">Zoro</span>Mv</span>
    </span>
  );
}
