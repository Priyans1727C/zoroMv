import { useMemo } from "react";
import { motion } from "framer-motion";
import { Link, useLocation, useNavigate } from "react-router";
import { Home, Clock, Compass, Heart, User, Settings, Play, ListPlus, MessagesSquare, ShieldCheck } from "lucide-react";
import Logo from "./Logo";
import { LazyImage } from "./Skeleton";
import useAuth from "../../features/auth/hooks/useAuth";
import useContinueWatching from "../../features/shared/hooks/usePlayer";



const NAV_MAIN = [
  { key: "home", label: "Home", icon: Home, path: "/" },
  { key: "explore", label: "Explore", icon: Compass, path: "/explore" },
  { key: "community", label: "Community", icon: MessagesSquare, path: "/community" },
];

const NAV_LIBRARY = [
  { key: "myList", label: "My List", icon: ListPlus, path: "/my-list" },
  { key: "favourites", label: "Favourites", icon: Heart, path: "/favourites" },
  { key: "continue", label: "Continue watching", icon: Clock, path: "/continue-watching" },
];

const NAV_ACCOUNT = [
  { key: "profile", label: "Profile", icon: User, path: "/profile" },
  { key: "settings", label: "Settings", icon: Settings, path: "/settings" },
];

const NAV_ADMIN = { key: "admin", label: "Admin", icon: ShieldCheck, path: "/admin" };

/** The account links, plus Admin for admins. */
const accountNav = (user) => (user?.role === "admin" ? [...NAV_ACCOUNT, NAV_ADMIN] : NAV_ACCOUNT);

export default function Sidebar() {
  const { user } = useAuth();
  const location = useLocation();

  const activeKey = useMemo(() => {
    const allItems = [...NAV_MAIN, ...NAV_LIBRARY, ...NAV_ACCOUNT, NAV_ADMIN];
    // The lists behind "See all" and search results belong to Explore.
    if (/^\/(browse|search)(\/|$)/.test(location.pathname)) return "explore";
    return allItems.find((item) => item.path === location.pathname)?.key;
  }, [location.pathname]);


  const { items: continueItems } = useContinueWatching();
  const navigate = useNavigate();

  return (
    <motion.aside
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="glass-panel sticky top-6 hidden h-[calc(100vh-3rem)] w-[260px] shrink-0 flex-col rounded-3xl p-6 lg:flex"
    >
      <Link to="/" aria-label="ZoroMv home" className="self-start rounded-lg px-2 outline-none focus-visible:ring-2 focus-visible:ring-primary/70">
        <Logo />
      </Link>

      <nav aria-label="Main" className="mt-8 flex flex-col gap-1">
        {NAV_MAIN.map((item) => (
          <NavButton key={item.key} item={item} isActive={item.key === activeKey} />
        ))}
      </nav>

      <div className="mx-2 my-4 h-px bg-border" />

      <nav aria-label="Library" className="flex flex-col gap-1">
        {NAV_LIBRARY.map((item) => (
          <NavButton key={item.key} item={item} isActive={item.key === activeKey} />
        ))}
      </nav>

      <div className="mx-2 my-4 h-px bg-border" />

      <nav aria-label="Account" className="flex flex-col gap-1">
        {accountNav(user).map((item) => (
          <NavButton key={item.key} item={item} isActive={item.key === activeKey} />
        ))}
      </nav>

      {continueItems.length > 0 && <div className="mt-6 flex min-h-0 flex-1 flex-col">
        <p className="px-2 text-sm font-semibold">
          Pick up where you left off
        </p>
        <div className="scroll-hide mt-3 flex flex-col gap-2 overflow-y-auto pr-1">
          {continueItems.map((item, i) => (
            <motion.button
              key={`${item.mediaType}-${item.id}`}
              onClick={() => navigate(`/watch/${item.mediaType}/${item.id}`)}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.3 + i * 0.08, duration: 0.4 }}
              whileHover={{ scale: 1.02 }}
              className="group flex items-center gap-3 rounded-2xl bg-surface-2/40 p-2 text-left transition-colors hover:bg-surface-2"
            >
              <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-lg">
                <LazyImage src={item.posterUrl} alt={item.title} className="h-full w-full rounded-lg"/>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{item.title}</p>
                <p className="truncate text-xs text-muted-foreground">{item.mediaType ==="tv" ? `S${item.season} E${item.episode}`: "Movie"}</p>
              </div>
              <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/5 text-foreground/80 transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                <Play className="h-3 w-3 fill-current" />
              </div>
            </motion.button>
          ))}
        </div>
      </div>}
    </motion.aside>
  );
}

function NavButton({ item, isActive }) {
  const Icon = item.icon;
  return (
    <Link to={item.path} aria-current={isActive ? "page" : undefined}>
      <motion.div
        whileHover={{ x: 4 }}
        whileTap={{ scale: 0.98 }}
        className="relative flex items-center gap-3 rounded-2xl px-4 py-2.5 text-sm font-medium"
      >
        {isActive && (
          <motion.span
            layoutId="navActive"
            transition={{ type: "spring", stiffness: 400, damping: 32 }}
            className="absolute inset-0 rounded-2xl bg-primary/10 ring-1 ring-primary/30"
          />
        )}
        <Icon className={`relative h-5 w-5 ${isActive ? "text-primary" : "text-foreground/70"}`} />
        <span className={`relative ${isActive ? "text-primary" : "text-foreground/80"}`}>
          {item.label}
        </span>
      </motion.div>
    </Link>
  );
}

export { NAV_MAIN, NAV_LIBRARY, accountNav };
