import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bell } from "lucide-react";

import NotificationList from "../../features/notifications/components/NotificationList";
import useNotifications from "../../features/notifications/hooks/useNotifications";
import useDismissOnOutsideClick from "../hooks/useDismissOnOutsideClick";

const SPRING = { type: "spring", stiffness: 420, damping: 32, mass: 0.7 };

/** The header's bell: how many are new, and the list. Opening it marks them read. */
export default function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);
  const { unreadCount } = useNotifications();
  useDismissOnOutsideClick(containerRef, () => setIsOpen(false), isOpen);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <motion.button
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={() => setIsOpen(!isOpen)}
        aria-label={unreadCount ? `Notifications, ${unreadCount} new` : "Notifications"}
        aria-expanded={isOpen}
        className={`glass-panel relative grid h-12 w-12 place-items-center rounded-full transition-shadow ${isOpen ? "ring-1 ring-primary/30" : ""}`}
      >
        <motion.span animate={{ rotate: isOpen ? [0, -12, 10, 0] : 0 }} transition={{ duration: 0.4 }}><Bell className="h-4 w-4" /></motion.span>
        {unreadCount > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground ring-2 ring-background">{unreadCount}</span>}
      </motion.button>
      <AnimatePresence>
        {isOpen && (
          <motion.section
            aria-label="Notifications"
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={SPRING}
            style={{ transformOrigin: "top right" }}
            className="glass-panel bg-none! bg-surface! absolute right-0 top-14 z-50 w-[min(90vw,400px)] overflow-hidden rounded-3xl shadow-[0_22px_45px_rgba(0,0,0,0.55)]"
          >
            <p className="border-b border-white/10 px-5 py-4 text-sm font-semibold">Notifications</p>
            <div className="scroll-hide max-h-[min(420px,60vh)] overflow-y-auto p-2.5">
              <NotificationList onNavigate={() => setIsOpen(false)} />
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
