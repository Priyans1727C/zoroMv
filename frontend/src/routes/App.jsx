import { Suspense, lazy } from "react";
import { Routes, Route } from "react-router";
import MainLayout from "../layouts/MainLayout";
import Home from "../features/home/Home";
import MovieDetails from "../features/shared/pages/CardDetails";
import Player from "../features/shared/pages/Player";
import SearchPage from "../features/shared/pages/Search";

import Browse from "../features/shared/pages/Browse";
import EntryGate from "../features/auth/components/EntryGate";
import AuthLayout from "../features/auth/components/AuthLayout";
import AuthPage from "../features/auth/pages/AuthPage";
import ForgotPasswordPage from "../features/auth/pages/ForgotPasswordPage";
import ResetPasswordPage from "../features/auth/pages/ResetPasswordPage";
import VerifyEmailPage from "../features/auth/pages/VerifyEmailPage";
import EmailActionPage from "../features/auth/pages/EmailActionPage";
import WelcomePage from "../features/auth/pages/WelcomePage";
import LibraryPage from "../features/library/pages/LibraryPage";
import ProfilePage from "../features/account/pages/ProfilePage";
import SettingsPage from "../features/account/pages/SettingsPage";
import { usePreferencesSync } from "../features/account/hooks/usePreferences";
import useHistorySync from "../features/shared/hooks/useHistorySync";
import ExplorePage from "../features/discover/pages/ExplorePage";
import CommunityPage from "../features/community/pages/CommunityPage";
import ContinueWatchingPage from "../features/history/pages/ContinueWatchingPage";
import NotificationsPage from "../features/notifications/pages/NotificationsPage";
import NotFoundPage from "../pages/NotFoundPage";

// Few people ever open it, so nobody else downloads it.
const AdminPage = lazy(() => import("../features/admin/pages/AdminPage"));

function App() {
  useHistorySync();
  usePreferencesSync();

  return (
     <Routes>
      <Route element={<EntryGate />}>
        <Route element={<MainLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="find/:mediaType/:slug" element={<MovieDetails />} />
          <Route path="watch/:mediaType/:slug" element={<Player />} />
          {/* <Route path="test" element={<StickyCardStack />} /> */}
          <Route path="/search" element={<SearchPage />} />
          <Route path="/browse/:category" element={<Browse />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/community" element={<CommunityPage />} />
          <Route path="/my-list" element={<LibraryPage key="watchlist" list="watchlist" />} />
          <Route path="/favourites" element={<LibraryPage key="favourites" list="favourites" />} />
          <Route path="/continue-watching" element={<ContinueWatchingPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/admin" element={<Suspense fallback={null}><AdminPage /></Suspense>} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>

      <Route path="/auth/action" element={<EmailActionPage />} />

      {/* Full screen, without the sidebar and header */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/welcome" element={<WelcomePage />} />
      </Route>
    </Routes>
  )
}

export default App
