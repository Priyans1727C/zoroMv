import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { AnimatePresence, motion } from "framer-motion";
import { LogIn, LogOut, User } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

import useAuth from "../../features/auth/hooks/useAuth";
import { logout } from "../../features/auth/api/authService";

const initials = (name = "") =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "?";

/** Topbar account button: "Sign in" for guests, avatar + menu when signed in. */
export default function UserMenu() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isOpen) return;
    const close = (event) => menuRef.current && !menuRef.current.contains(event.target) && setIsOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [isOpen]);

  if (isLoading) {
    return <div className="glass-panel hidden h-12 w-32 shrink-0 animate-pulse rounded-full sm:block" />;
  }

  if (!isAuthenticated) {
    return (
      <Link
        to="/login"
        state={{ from: location.pathname + location.search }}
        className="glass-panel hidden h-12 shrink-0 items-center gap-2 rounded-full px-5 text-sm font-semibold hover:text-primary sm:flex"
      >
        <LogIn className="h-4 w-4" /> Sign in
      </Link>
    );
  }

  async function handleLogout() {
    setIsOpen(false);
    await logout().catch(() => {});
    queryClient.removeQueries({ queryKey: ["history"] });
    navigate("/");
  }

  return (
    <div ref={menuRef} className="relative hidden shrink-0 sm:block">
      <motion.button
        whileHover={{ scale: 1.05 }}
        onClick={() => setIsOpen((open) => !open)}
        className="glass-panel flex h-12 items-center gap-3 rounded-full pl-1 pr-4"
        aria-haspopup="menu"
        aria-expanded={isOpen}
      >
        {user.avatar_url ? (
          <img src={user.avatar_url} alt="" className="h-10 w-10 rounded-full object-cover" />
        ) : (
          <div className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-primary/60 to-primary/20 text-sm font-bold text-primary-foreground">
            {initials(user.display_name)}
          </div>
        )}
        <span className="max-w-[120px] truncate text-sm font-medium">{user.display_name}</span>
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            style={{ transformOrigin: "top right" }}
            className="glass-panel absolute right-0 top-14 z-50 w-56 overflow-hidden rounded-2xl p-2 shadow-[0_22px_45px_rgba(0,0,0,0.55)]"
          >
            <div className="px-3 py-2">
              <p className="truncate text-sm font-semibold">{user.display_name}</p>
              <p className="truncate text-xs text-muted-foreground">@{user.username}</p>
            </div>
            <div className="my-1 h-px bg-white/10" />
            <Link role="menuitem" to="/profile" onClick={() => setIsOpen(false)} className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-white/10">
              <User className="h-4 w-4" /> Profile
            </Link>
            <button role="menuitem" onClick={handleLogout} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-red-300 hover:bg-red-500/10">
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
