import { Link, Navigate, useSearchParams } from "react-router";

import useAuth from "../../auth/hooks/useAuth";
import PageHero from "../../shared/components/page/PageHero";
import { chip } from "../../shared/components/page/styles";
import useAmbientBackdrop from "../../shared/hooks/useAmbientBackdrop";
import Comments from "../components/Comments";
import Notifications from "../components/Notifications";
import Overview from "../components/Overview";
import Servers from "../components/Servers";
import Users from "../components/Users";

const TABS = [
  { key: "overview", label: "Overview", Content: Overview },
  { key: "users", label: "Users", Content: Users },
  { key: "comments", label: "Comments", Content: Comments },
  { key: "notifications", label: "Notifications", Content: Notifications },
  { key: "servers", label: "Servers", Content: Servers },
];

/** /admin?tab=…: run the site. Only for accounts with the admin role (the API checks it too). */
export default function AdminPage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [params] = useSearchParams();
  const backdropUrl = useAmbientBackdrop(7);
  if (isLoading) return null;
  if (!isAuthenticated || user.role !== "admin") return <Navigate to="/" replace />;

  const { key: current, Content } = TABS.find((tab) => tab.key === params.get("tab")) ?? TABS[0];

  return (
    <div className="flex flex-col gap-6 pb-10">
      <PageHero title="Admin" description="Users, comments, notifications and streaming servers." backdropUrl={backdropUrl} />
      <nav aria-label="Admin sections" className="scroll-hide -mx-1 flex gap-2 overflow-x-auto p-1">
        {TABS.map(({ key, label }) => (
          <Link key={key} to={key === "overview" ? "/admin" : `?tab=${key}`} aria-current={key === current ? "page" : undefined} className={chip(key === current)}>
            {label}
          </Link>
        ))}
      </nav>
      <Content />
    </div>
  );
}
