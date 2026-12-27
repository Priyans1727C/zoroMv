import { lazy } from "react";

// Home and the sign-in page aren't here: visits start on them, so App imports them directly.
const loaders = [];

/** A page that is downloaded when it is first needed. */
function page(load) {
  loaders.push(load);
  return Object.assign(lazy(load), { preload: () => load().catch(() => {}) }); // rendering it reports the error
}

export const MovieDetails = page(() => import("../features/shared/pages/CardDetails"));
export const Player = page(() => import("../features/shared/pages/Player"));
export const SearchPage = page(() => import("../features/shared/pages/Search"));
export const Browse = page(() => import("../features/shared/pages/Browse"));
export const ExplorePage = page(() => import("../features/discover/pages/ExplorePage"));
export const CommunityPage = page(() => import("../features/community/pages/CommunityPage"));
export const LibraryPage = page(() => import("../features/library/pages/LibraryPage"));
export const ContinueWatchingPage = page(() => import("../features/history/pages/ContinueWatchingPage"));
export const ProfilePage = page(() => import("../features/account/pages/ProfilePage"));
export const SettingsPage = page(() => import("../features/account/pages/SettingsPage"));
export const NotificationsPage = page(() => import("../features/notifications/pages/NotificationsPage"));
export const NotFoundPage = page(() => import("../pages/NotFoundPage"));

export const ForgotPasswordPage = page(() => import("../features/auth/pages/ForgotPasswordPage"));
export const ResetPasswordPage = page(() => import("../features/auth/pages/ResetPasswordPage"));
export const VerifyEmailPage = page(() => import("../features/auth/pages/VerifyEmailPage"));
export const EmailActionPage = page(() => import("../features/auth/pages/EmailActionPage"));
export const WelcomePage = page(() => import("../features/auth/pages/WelcomePage"));

// Few people ever open it, so it isn't fetched ahead like the others.
export const AdminPage = lazy(() => import("../features/admin/pages/AdminPage"));

/** Start fetching the page of the opened address before React asks for it. */
export function preloadFirstPage() {
  const { pathname } = window.location;
  if (pathname.startsWith("/find/")) MovieDetails.preload();
  else if (pathname.startsWith("/watch/")) Player.preload();
}

/** Fetch every other page in the background, so moving around stays instant. */
export function preloadOtherPages() {
  loaders.forEach((load) => load().catch(() => {}));
}
