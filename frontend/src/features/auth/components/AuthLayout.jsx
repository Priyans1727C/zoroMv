import { Suspense } from "react";
import { Outlet } from "react-router";
import { Loader2 } from "lucide-react";

import Headline from "./Headline";
import PosterWall from "./PosterWall";

/** Full-screen frame of every auth page. The wall and headline stay mounted, so it keeps drifting between pages. */
export default function AuthLayout() {
  return (
    <div className="relative min-h-dvh text-foreground">
      <PosterWall />
      <Headline />
      {/* The next page's code can take a moment on a slow connection. */}
      <Suspense fallback={<Loader2 className="absolute inset-0 m-auto h-8 w-8 animate-spin text-primary" aria-label="Loading" />}>
        <Outlet />
      </Suspense>
    </div>
  );
}
