import { LogIn } from "lucide-react";
import { Link } from "react-router";

import { useTrendingHome } from "../../home/hooks/useHome";
import CardRail from "../../shared/components/CardRail";
import PageHero from "../../shared/components/page/PageHero";
import useAmbientBackdrop from "../../shared/hooks/useAmbientBackdrop";
import { ghostPill, primaryPill } from "../../shared/components/page/styles";
import { useRequireSignIn } from "../hooks/useLibrary";

/** What guests see on account pages: why to sign in, and something to watch either way. */
export default function SignInPrompt({ title, description, backdropIndex = 0, secondary }) {
  const requireSignIn = useRequireSignIn();
  const backdropUrl = useAmbientBackdrop(backdropIndex);
  const { data: trending } = useTrendingHome();

  return (
    <div className="flex flex-col gap-8 pb-10">
      <PageHero title={title} description={description} backdropUrl={backdropUrl} tall>
        <button onClick={requireSignIn} className={primaryPill}><LogIn className="h-4 w-4" /> Sign in</button>
        {secondary ?? <Link to="/explore" className={ghostPill}>Explore titles</Link>}
      </PageHero>
      {trending && <CardRail title="Trending today" items={trending} cardVariant="poster" seeAllHref="/browse/trending" />}
    </div>
  );
}
