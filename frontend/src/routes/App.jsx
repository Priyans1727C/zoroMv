import { BrowserRouter, Routes, Route } from "react-router";
import MainLayout from "../layouts/MainLayout";
import Home from "../features/home/Home";
import MovieDetails from "../features/shared/pages/CardDetails";
import Player from "../features/shared/pages/Player";
import SearchPage from "../features/shared/pages/Search";

import Browse from "../features/shared/pages/Browse";
import AuthPage from "../features/auth/pages/AuthPage";
import LibraryPage from "../features/library/pages/LibraryPage";
import useHistorySync from "../features/shared/hooks/useHistorySync";
import ComingSoonPage from "../features/shared/components/CommingSoon";
import { Compass, User, Settings } from "lucide-react";

const COMING_SOON_ROUTES = [
  { path: "/explore", title: "Explore", icon: Compass, description: "Discovery browsing is on the way." },
  { path: "/community", title: "Community", icon: Compass, description: "Community features are coming soon." },
  { path: "/profile", title: "Profile", icon: User, description: "Profile pages are not live yet." },
  { path: "/settings", title: "Settings", icon: Settings, description: "Settings are still being built." },
];


function App() {
  useHistorySync();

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
