import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useReducedMotion } from "framer-motion";

import { enterAsGuest } from "../entry";

const TEAR_MS = 650;

/**
 * Leaving an auth page for the app: tear off part of the ticket ("account" for the
 * stub, "guest" for the bottom strip), then return to the page the visitor came for.
 */
export default function useTicketExit() {
  const navigate = useNavigate();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const returnTo = location.state?.from ?? "/";
  const [torn, setTorn] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const enter = (part) => {
    const leave = () => navigate(returnTo, { replace: true });
    if (part === "guest") enterAsGuest();
    if (reduceMotion) return leave();
    setTorn(part);
    timer.current = setTimeout(leave, TEAR_MS);
  };

  return { torn, enter, returnTo };
}
