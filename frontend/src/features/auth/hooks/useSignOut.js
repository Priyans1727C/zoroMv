import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";

import { logout } from "../api/authService";

/** Sign out, forget per-user cached data, go home. */
export default function useSignOut() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return async () => {
    await logout().catch(() => {});
    queryClient.removeQueries({ queryKey: ["history"] });
    navigate("/");
  };
}
