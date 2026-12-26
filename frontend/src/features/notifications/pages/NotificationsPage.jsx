import useAuth from "../../auth/hooks/useAuth";
import PageHero from "../../shared/components/page/PageHero";
import useAmbientBackdrop from "../../shared/hooks/useAmbientBackdrop";
import NotificationList from "../components/NotificationList";

/** /notifications: the bell's list as a page, for phones. */
export default function NotificationsPage() {
  const { user } = useAuth();
  const backdropUrl = useAmbientBackdrop(5);
  return (
    <div className="flex flex-col gap-6 pb-10">
      <PageHero title="Notifications" backdropUrl={backdropUrl} />
      <div className="glass-panel rounded-3xl p-2.5 sm:p-4">
        <NotificationList key={user?.id ?? "guest"} />
      </div>
    </div>
  );
}
