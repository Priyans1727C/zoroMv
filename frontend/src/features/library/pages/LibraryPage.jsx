import { useState } from "react";
import { Link } from "react-router";
import { X } from "lucide-react";

import useAuth from "../../auth/hooks/useAuth";
import PageHero from "../../shared/components/page/PageHero";
import useAmbientBackdrop from "../../shared/hooks/useAmbientBackdrop";
import TitleGrid, { Notice } from "../../shared/components/page/TitleGrid";
import { chip, primaryPill } from "../../shared/components/page/styles";
import { useFetchById } from "../../home/hooks/useHome";
import { apiErrorMessage } from "../../../api/client";
import SignInPrompt from "../components/SignInPrompt";
import { LISTS } from "../api/libraryService";
import { useLibraryList, useLibraryRemove } from "../hooks/useLibrary";

const FILTERS = [
  { value: undefined, label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "Series" },
];

const COPY = {
  watchlist: { description: "Movies and series you want to watch next.", guest: "Save movies and series to watch later, on every device.", backdrop: 1 },
  favourites: { description: "The titles you loved.", guest: "Keep the titles you love in one place, on every device.", backdrop: 3 },
};

/** Backdrop of the most recently saved title. Saved items only store a poster. */
function LatestHero({ item, ...hero }) {
  const { data } = useFetchById(item.type, item.id);
  return <PageHero {...hero} backdropUrl={data?.backdropUrl} />;
}

function Library({ list }) {
  const meta = LISTS[list];
  const [mediaType, setMediaType] = useState(undefined);
  const query = useLibraryList(list, mediaType);
  const remove = useLibraryRemove(list);
  const ambient = useAmbientBackdrop(COPY[list].backdrop);

  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const total = query.data?.pages[0]?.total ?? 0;
  const hero = {
    title: meta.label,
    description: total ? `${total} title${total === 1 ? "" : "s"}` : COPY[list].description,
  };

  return (
    <div className="flex flex-col gap-6 pb-10">
      {items.length ? <LatestHero item={items[0]} {...hero} /> : <PageHero {...hero} backdropUrl={ambient} />}

      <div className="flex gap-2" role="group" aria-label="Type">
        {FILTERS.map((filter) => (
          <button key={filter.label} onClick={() => setMediaType(filter.value)} aria-pressed={mediaType === filter.value} className={chip(mediaType === filter.value)}>
            {filter.label}
          </button>
        ))}
      </div>

      {remove.isError && (
        <p role="alert" className="rounded-2xl bg-red-500/10 px-4 py-3 text-sm text-red-300">{apiErrorMessage(remove.error)}</p>
      )}

      <TitleGrid
        query={query}
        items={items}
        empty={
          <Notice title="Nothing here yet" action={<Link to="/explore" className={primaryPill}>Explore titles</Link>}>
            {list === "favourites" ? "Tap the heart on a title to add it." : "Tap + on a title to add it."}
          </Notice>
        }
        renderAction={(item) => (
          <button
            onClick={() => remove.mutate({ mediaType: item.type, id: item.id })}
            disabled={remove.isPending}
            aria-label={`Remove ${item.title} from ${meta.label}`}
            className="grid h-10 w-10 place-items-center rounded-full bg-black/60 text-white outline-none backdrop-blur-sm transition-colors hover:bg-red-500/80 focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      />
    </div>
  );
}

/** /my-list and /favourites. */
export default function LibraryPage({ list }) {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return null;
  if (!isAuthenticated) {
    return <SignInPrompt title={LISTS[list].label} description={COPY[list].guest} backdropIndex={COPY[list].backdrop} />;
  }
  return <Library list={list} />;
}
