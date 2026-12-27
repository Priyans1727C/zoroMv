import { Link } from "react-router";

import PageHero from "../features/shared/components/page/PageHero";
import useAmbientBackdrop from "../features/shared/hooks/useAmbientBackdrop";
import { ghostPill, primaryPill } from "../features/shared/components/page/styles";

export default function NotFoundPage() {
  const backdropUrl = useAmbientBackdrop(5);
  return (
    <PageHero title="Page not found" description="The link may be old, or the address mistyped." backdropUrl={backdropUrl} tall>
      <Link to="/" className={primaryPill}>Go to Home</Link>
      <Link to="/explore" className={ghostPill}>Explore titles</Link>
    </PageHero>
  );
}
