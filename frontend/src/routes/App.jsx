import { Suspense } from "react";
import { Routes, Route } from "react-router";
import MainLayout from "../layouts/MainLayout";
import Home from "../features/home/Home";
import AuthLayout from "../features/auth/components/AuthLayout";
import AuthPage from "../features/auth/pages/AuthPage";
import EntryGate from "../features/auth/components/EntryGate";
import { usePreferencesSync } from "../features/account/hooks/usePreferences";
import useHistorySync from "../features/shared/hooks/useHistorySync";
import {
  AdminPage, Browse, CommunityPage, ContinueWatchingPage, EmailActionPage, ExplorePage, ForgotPasswordPage,
  LibraryPage, MovieDetails, NotFoundPage, NotificationsPage, Player, ProfilePage, ResetPasswordPage,
  SearchPage, SettingsPage, VerifyEmailPage, WelcomePage,
} from "./pages";

function App() {
  useHistorySync();
  usePreferencesSync();

  return (
    <Suspense fallback={null}>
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
          <Route path="/admin" element={<AdminPage />} />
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
    </Suspense>
  )
}

export default App
