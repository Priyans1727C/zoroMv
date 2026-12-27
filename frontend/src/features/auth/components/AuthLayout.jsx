import { Suspense } from "react";
import { Outlet } from "react-router";

import Headline from "./Headline";
import PosterWall from "./PosterWall";

/** Full-screen frame of every auth page. The wall and headline stay mounted, so it keeps drifting between pages. */
export default function AuthLayout() {
  return (
    <div className="relative min-h-dvh text-foreground">
      <PosterWall />
      <Headline />
      <Suspense fallback={null}>
        <Outlet />
      </Suspense>
    </div>
  );
}
