import { Link } from "react-router";

import Logo from "./Logo";

const COLUMNS = [
  { title: "Watch", links: [["Movies", "/explore?type=movie"], ["Series", "/explore?type=tv"], ["Trending", "/browse/trending"], ["Top rated", "/browse/top_rated_movies"]] },
  { title: "Your library", links: [["My List", "/my-list"], ["Favourites", "/favourites"], ["Continue watching", "/continue-watching"]] },
  { title: "ZoroMv", links: [["Community", "/community"], ["Profile", "/profile"], ["Settings", "/settings"]] },
];

export default function Footer() {
  return (
    <footer className="mt-6 border-t border-white/10 pb-4 pt-8 text-sm">
      <div className="flex flex-col gap-8 lg:flex-row lg:justify-between">
        <div className="max-w-xs">
          <Logo className="text-xl" />
          <p className="mt-2 leading-relaxed text-muted-foreground">Movies and series to watch, save and talk about.</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-7 sm:grid-cols-3 lg:gap-x-16">
          {COLUMNS.map(({ title, links }) => (
            <div key={title}>
              <p className="font-semibold">{title}</p>
              <ul className="mt-2">
                {links.map(([label, to]) => (
                  <li key={to}>
                    <Link to={to} className="inline-block py-1.5 text-muted-foreground outline-none transition-colors hover:text-primary focus-visible:text-primary">{label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="mt-8 flex flex-col gap-1 text-xs leading-relaxed text-muted-foreground sm:flex-row sm:justify-between sm:gap-6">
        <p>© 2026 ZoroMv. Created by <span className="font-medium text-foreground">Priyanshu Singh</span>.</p>
        <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
      </div>
    </footer>
  );
}
