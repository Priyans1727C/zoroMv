import { BrowserRouter, Routes, Route } from "react-router";
import MainLayout from "../layouts/MainLayout";
import Home from "../features/home/Home";
import MovieDetails from "../features/shared/pages/CardDetails";
import Player from "../features/shared/pages/Player";
import SearchPage from "../features/shared/pages/Search";

import Browse from "../features/shared/pages/Browse";
import AuthPage from "../features/auth/pages/AuthPage";
import LibraryPage from "../features/library/pages/LibraryPage";
import ProfilePage from "../features/account/pages/ProfilePage";
import SettingsPage from "../features/account/pages/SettingsPage";
import AdminPage from "../features/admin/pages/AdminPage";
import { usePreferencesSync } from "../features/account/hooks/usePreferences";
import useHistorySync from "../features/shared/hooks/useHistorySync";
import ComingSoonPage from "../features/shared/components/CommingSoon";
import { Compass } from "lucide-react";

const COMING_SOON_ROUTES = [
  { path: "/explore", title: "Explore", icon: Compass, description: "Discovery browsing is on the way." },
  { path: "/community", title: "Community", icon: Compass, description: "Community features are coming soon." },
];


function App() {
  useHistorySync();
  usePreferencesSync();

  return (
     <Routes>
      <Route element={<MainLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="find/:mediaType/:slug" element={<MovieDetails />} />
        <Route path="watch/:mediaType/:slug" element={<Player />} />
        {/* <Route path="test" element={<StickyCardStack />} /> */}
        <Route path="/search" element={<SearchPage />} />
        <Route path="/browse/:category" element={<Browse />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/my-list" element={<LibraryPage key="watchlist" list="watchlist" />} />
        <Route path="/favourites" element={<LibraryPage key="favourites" list="favourites" />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/admin" element={<AdminPage />} />
        {COMING_SOON_ROUTES.map((route) => (
          <Route
            key={route.path}
            path={route.path}
            element={<ComingSoonPage {...route} />}
          />
        ))}
      </Route>

        <Route path="*" element={<ComingSoonPage/>} />
    </Routes>
  )
}

export default App
