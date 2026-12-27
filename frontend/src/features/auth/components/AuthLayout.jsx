import { Suspense } from "react";
import { Outlet } from "react-router";

import PosterWall from "./PosterWall";

/** Full-screen frame of every auth page. The wall stays mounted, so it keeps drifting between pages. */
export default function AuthLayout() {
  return (
    <div className="relative min-h-dvh text-foreground">
      <PosterWall />
      <Suspense fallback={null}>
        <Outlet />
      </Suspense>
    </div>
  );
}
