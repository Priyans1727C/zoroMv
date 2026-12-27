import { Navigate, Outlet, useLocation } from "react-router";

import { hasEntered } from "../entry";
import useAuth from "../hooks/useAuth";

/** Sends anyone not signed in to /login, which returns them to the page they opened. */
export default function EntryGate() {
  const location = useLocation();
  useAuth(); // check again when the session ends, not only when the page changes
  if (hasEntered()) return <Outlet />;
  return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
}
