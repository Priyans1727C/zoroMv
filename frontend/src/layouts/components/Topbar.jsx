import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { Bell, CheckCheck, ChevronDown, ChevronRight, Loader2, Search, X } from "lucide-react";
import { PosterSkeleton } from "./Skeleton";
// import { useSearchResults } from "../hooks/useSearch";

import { applyPersonFilter, NOTIFICATION_TYPE_CONFIG, INITIAL_NOTIFICATIONS } from "./topbarHelper";
import { useSearchHome } from "../../features/home/hooks/useHome";
import { exploreUrl } from "../../features/discover/exploreFilters";
import UserMenu from "./UserMenu";




/* ── Constants ── */
const CATEGORY_LINKS = {
  All: "/browse/trending",
  Movies: exploreUrl({ type: "movie" }),
  Series: exploreUrl({ type: "tv" }),
  Anime: exploreUrl({ type: "tv", genre: "16", lang: "ja" }),
  Documentary: exploreUrl({ type: "movie", genre: "99" }),
};
const CATEGORIES_ITEMS = Object.keys(CATEGORY_LINKS);

/** The category that matches the current /explore filters. */
function categoryFromUrl(pathname, params) {
  if (pathname !== "/explore") return "All";
  if (params.get("genre") === "99") return "Documentary";
  if (params.get("type") !== "tv") return "Movies";
  return params.get("genre") === "16" && params.get("lang") === "ja" ? "Anime" : "Series";
}
const SPRING_TRANSITION = { type: "spring", stiffness: 420, damping: 32, mass: 0.7 };
const STAGGER_DELAY_MS = 35;
const NOTIFICATIONS_READ_KEY = "zoromv_notifications_read";








/* ── Hooks ── */
function useDismissOnOutsideClick(elementRef, onDismiss, isActive) {
  useEffect(() => {
    if (!isActive) return;
    const handlePointerDown = (event) => { if (elementRef.current && !elementRef.current.contains(event.target)) onDismiss(); };
    const handleKeyDown = (event) => { if (event.key === "Escape") onDismiss(); };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => { document.removeEventListener("mousedown", handlePointerDown); document.removeEventListener("touchstart", handlePointerDown); document.removeEventListener("keydown", handleKeyDown); };
  }, [elementRef, onDismiss, isActive]);
}








export default function TopBar() {
  const navigate = useNavigate();
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  
  const [searchParams] = useSearchParams();
  const { pathname } = useLocation();
  const currentCategoryValue = categoryFromUrl(pathname, searchParams);
  const [searchQuery, setSearchQuery] = useState("");
  const [isInputFocused, setIsInputFocused] = useState(false);
  const isSearchResultsOpen = isInputFocused && searchQuery.trim().length > 0;
  const [isDebouncing, setIsDebouncing] = useState(false);
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  
  
  
  
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [notifications, setNotifications] = useState(() =>
    localStorage.getItem(NOTIFICATIONS_READ_KEY) ? INITIAL_NOTIFICATIONS.map((n) => ({ ...n, isUnread: false })) : INITIAL_NOTIFICATIONS);
  useEffect(() => {
    if (notifications.every((n) => !n.isUnread)) localStorage.setItem(NOTIFICATIONS_READ_KEY, "1");
  }, [notifications]);
  const unreadCount = notifications.filter((notification) => notification.isUnread).length;
  
  const searchContainerRef = useRef(null), notificationContainerRef = useRef(null), searchInputRef = useRef(null);




  //setting query with prams
  useEffect(() => {
    setSearchQuery(searchParams.get("q") ?? "");
  }, [searchParams]);


  //DebouncedSearch logic
  useEffect(() => {
    const trimmedQuery = searchQuery.trim();
    if (!trimmedQuery) {
      setDebouncedSearchQuery("");
      setIsDebouncing(false);
      return;
    }
    setIsDebouncing(true);
    const timeoutId = setTimeout(() => { setDebouncedSearchQuery(trimmedQuery); setIsDebouncing(false); }, 500);
    return () => clearTimeout(timeoutId);
  }, [searchQuery]);

  useDismissOnOutsideClick(searchContainerRef, () => setIsInputFocused(false), isSearchResultsOpen);
  useDismissOnOutsideClick(notificationContainerRef, () => setIsNotificationOpen(false), isNotificationOpen);









  //-----------------------------------  Api Data feactching ---------------------------------------------------------------------------------------------------------------------//

  const { data: rawSearchData, isFetching, isPending, } = useSearchHome(debouncedSearchQuery);
  const results = useMemo(() => applyPersonFilter(rawSearchData ?? []), [rawSearchData]);
  const isLoading = isDebouncing || (Boolean(debouncedSearchQuery) && (isPending || isFetching));


  const handleSearchSubmit = useCallback((event) => {
    event?.preventDefault();
    const trimmedQuery = searchQuery.trim();
    if (!trimmedQuery) { searchInputRef.current?.focus(); return; }
    setIsInputFocused(false); searchInputRef.current?.blur();
    navigate(`/search?q=${encodeURIComponent(trimmedQuery)}`);
  }, [searchQuery, navigate]);











  return (
    <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
      className="sticky top-0 z-40 -mx-3 -mt-3 hidden items-center gap-3 bg-background/80 px-3 pt-3 pb-3 backdrop-blur-xl sm:-mx-4 sm:-mt-4 sm:px-4 sm:pt-4 lg:-mx-6 lg:-mt-6 lg:flex lg:px-6 lg:pt-6">


      {/* Category */}
      <CategoryDropdown categoryItems={CATEGORIES_ITEMS} currentCategoryValue={currentCategoryValue} setCurrentCategoryValue={(selectedCategory) => { navigate(CATEGORY_LINKS[selectedCategory]); setIsCategoryOpen(false); }} isCategoryOpen={isCategoryOpen} setIsCategoryOpen={setIsCategoryOpen} />

      {/* Search */}
      <div ref={searchContainerRef} className="relative min-w-0 flex-1">
        <form onSubmit={handleSearchSubmit} className={`glass-panel flex h-12 min-w-0 items-center gap-3 rounded-full px-5 transition-shadow ${isSearchResultsOpen ? "ring-1 ring-primary/30" : ""}`}>
          <input ref={searchInputRef} value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} onFocus={() => setIsInputFocused(true)} placeholder="Search movies, series, anime..." className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
          {searchQuery && <button type="button" onClick={() => { setSearchQuery(""); searchInputRef.current?.focus(); }} aria-label="Clear" className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-white/10 hover:text-foreground"><X className="h-3 w-3" strokeWidth={2.5} /></button>}
          {isLoading ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" /> : <button type="submit" aria-label="Search" className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-primary"><Search className="h-4 w-4" /></button>}
        </form>

        <AnimatePresence>
          {isSearchResultsOpen && (
            <motion.div initial={{ opacity: 0, y: -8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={SPRING_TRANSITION} style={{ transformOrigin: "top center" }} className="glass-panel bg-none! bg-surface! absolute inset-x-0 top-14 z-50 overflow-hidden rounded-3xl shadow-[0_22px_45px_rgba(0,0,0,0.55)]">
              <div className="scroll-hide max-h-[min(420px,60vh)] overflow-y-auto p-2.5">
                <p className="px-3 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{isLoading ? "Searching..." : `Results for "${searchQuery.trim()}"`}</p>
                {isLoading ? <SearchResultsSkeleton /> : results.length === 0 ? <SearchEmptyState /> : <div className="flex flex-col gap-1">{results.map((result, index) => <SearchResultRow key={result.id} result={result} index={index} setPannel={setIsInputFocused} />)}</div>}
              </div>
              {!isLoading && searchQuery.trim() && <div className="border-t border-white/10 p-2"><button onClick={handleSearchSubmit} className="flex w-full items-center justify-center gap-1.5 rounded-2xl py-2 text-xs font-semibold text-primary hover:bg-primary/10">View all results<ChevronRight className="h-3.5 w-3.5" /></button></div>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Notifications */}
      <div ref={notificationContainerRef} className="relative shrink-0">
        <IconButtonPill onClick={() => { setIsNotificationOpen(!isNotificationOpen); }} isActive={isNotificationOpen} label="Notifications">
          <motion.span animate={{ rotate: isNotificationOpen ? [0, -12, 10, 0] : 0 }} transition={{ duration: 0.4 }}><Bell className="h-4 w-4" /></motion.span>
          {unreadCount > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground ring-2 ring-background">{unreadCount}</span>}
        </IconButtonPill>
        <AnimatePresence>
          {isNotificationOpen && (
            <motion.div initial={{ opacity: 0, y: -8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={SPRING_TRANSITION} style={{ transformOrigin: "top right" }} className="glass-panel bg-none! bg-surface! absolute right-0 top-14 z-50 w-[min(90vw,400px)] overflow-hidden rounded-3xl shadow-[0_22px_45px_rgba(0,0,0,0.55)]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <div className="flex items-center gap-2"><p className="text-sm font-semibold">Notifications</p>{unreadCount > 0 && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary ring-1 ring-primary/30">{unreadCount} new</span>}</div>
                <button onClick={() => setNotifications((prevNotifications) => prevNotifications.map((notif) => ({ ...notif, isUnread: false })))} disabled={!unreadCount} className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 disabled:text-muted-foreground"><CheckCheck className="h-3.5 w-3.5" />Read all</button>
              </div>
              <div className="scroll-hide max-h-[min(420px,60vh)] overflow-y-auto p-2.5"><div className="flex flex-col gap-1">{notifications.map((notification) => <NotificationRow key={notification.id} notification={notification} onMarkAsRead={() => setNotifications((prevNotifications) => prevNotifications.map((item) => item.id === notification.id ? { ...item, isUnread: false } : item))} />)}</div></div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>


      {/* Profile */}
      <UserMenu />

    </motion.div>
  );
}








//components

function CategoryDropdown({ categoryItems, currentCategoryValue, setCurrentCategoryValue, isCategoryOpen, setIsCategoryOpen }) {
  return (
    <div className="relative shrink-0">
      <button onClick={() => setIsCategoryOpen(!isCategoryOpen)} className="glass-panel flex h-12 items-center gap-2 rounded-full px-5 text-sm font-medium">
        {currentCategoryValue}<motion.span animate={{ rotate: isCategoryOpen ? 180 : 0 }} transition={{ duration: 0.2 }}><ChevronDown className="h-4 w-4" /></motion.span>
      </button>
      <AnimatePresence>
        {isCategoryOpen && (
          <motion.div initial={{ opacity: 0, y: -8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.96 }} transition={{ duration: 0.2 }} className="glass-panel bg-none! bg-surface! absolute left-0 top-14 z-50 w-44 overflow-hidden rounded-2xl p-2">
            {categoryItems.map((item) => <button key={item} onClick={() => setCurrentCategoryValue(item)} className={`block w-full rounded-xl px-3 py-2 text-left text-sm transition-colors ${item === currentCategoryValue ? "bg-primary/15 text-primary" : "hover:bg-white/5"}`}>{item}</button>)}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}



function SearchResultRow({ result, index, setPannel }) {
  const navigateTO = useNavigate();
  return (
    <motion.button type="button" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2, delay: (index * STAGGER_DELAY_MS) / 1000 }} onClick={()=> {navigateTO(`/find/${result.type}/${result.id}`); setPannel(false)}} className="group/r flex w-full items-center gap-3 rounded-2xl p-2 text-left hover:bg-white/10">
      <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-surface-2 ring-1 ring-white/10">{result.posterUrl && <img src={result.posterUrl} alt="" className="h-full w-full object-cover" />}</div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{result.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          <span>{result.year ?? "TBA"}</span><span className="h-0.5 w-0.5 rounded-full bg-white/30" />
          <span>★ {Number(result.rating) > 0 ? Number(result.rating).toFixed(1) : "NR"}</span><span className="h-0.5 w-0.5 rounded-full bg-white/30" />
          <span className={`font-medium ${result.type === "tv" ? "text-foreground/80" : "text-primary"}`}>{result.type === "tv" ? "Series" : "Movie"}</span>
        </div>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-white/20 group-hover/r:text-white/60" />
    </motion.button>
  );
}

function SearchEmptyState() {
  return <div className="flex flex-col items-center gap-2 py-10 text-center"><Search className="h-6 w-6 text-muted-foreground/50" /><p className="text-sm text-muted-foreground">No matches</p></div>;
}

function SearchResultsSkeleton() {
  return <div className="flex flex-col gap-1">{[0, 1, 2, 3].map((index) => <div key={index} className="flex items-center gap-3 rounded-2xl p-2"><PosterSkeleton className="h-14 w-10 shrink-0 rounded-lg" /><div className="flex min-w-0 flex-1 flex-col gap-2"><span className="shimmer h-3.5 w-2/3 rounded-full bg-surface-2" /><span className="shimmer h-2.5 w-1/3 rounded-full bg-surface-2" /></div></div>)}</div>;
}




function IconButtonPill({ onClick, isActive, label, children }) {
  return (
    <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} onClick={onClick} aria-label={label}
      className={`glass-panel relative grid h-12 w-12 place-items-center rounded-full transition-shadow ${isActive ? "ring-1 ring-primary/30" : ""}`}>
      {children}
    </motion.button>
  );
}

function NotificationRow({ notification, onMarkAsRead }) {
  const config = NOTIFICATION_TYPE_CONFIG[notification.type] ?? NOTIFICATION_TYPE_CONFIG.system;
  const NotificationIcon = config.icon;
  return (
    <motion.button initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2 }} onClick={onMarkAsRead}
      className={`group/n flex w-full items-start gap-3 rounded-2xl p-2.5 text-left hover:bg-white/10 ${notification.isUnread ? "bg-primary/5" : ""}`}>
     <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${config.iconClassName}`}><NotificationIcon className="h-4 w-4" /></div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2"><p className="truncate text-sm font-semibold">{notification.title}</p>{notification.isUnread && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}</div>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{notification.message}</p>
      </div>
    </motion.button>
  );
}

