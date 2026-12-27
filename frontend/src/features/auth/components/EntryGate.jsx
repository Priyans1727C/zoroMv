import { Navigate, Outlet, useLocation } from "react-router";

import { hasEntered } from "../entry";

/** Sends first-time visitors to /login, which returns them to the page they opened. */
export default function EntryGate() {
  const location = useLocation();
  if (hasEntered()) return <Outlet />;
  return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
}
