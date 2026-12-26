import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Link, useParams } from "react-router";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, SkipForward } from "lucide-react";

import { CommentsSection } from "../components/CommentSection";
import {
    VideoFrame,
    ServerSelector,
    EpisodesSection,
    EASE,
} from "../components/PlayerSections";

import { Skeleton } from "../components/LazyLoading";
import { Notice } from "../components/page/TitleGrid";
import { ghostPill, primaryPill } from "../components/page/styles";
import { useStreamingSources } from "../hooks/useStreaming";

import {
    useFetchById,
    useFetchSeasonEpisodes,
    useRecommendations,
} from "../../home/hooks/useHome";

import useContinueWatching from "../hooks/usePlayer";
import usePageTitle from "../hooks/usePageTitle";

const MIN_WATCH_TIME = 2 * 60 * 1000;

export default function Player() {
    const { mediaType, slug: streamId } = useParams();
    const isSeries = mediaType === "tv";

    // 1. Separate the "Playing" state from the "List/UI" state
    const [playingSeason, setPlayingSeason] = useState(1);
    const [playingEpisode, setPlayingEpisode] = useState(1);
    const [listSeason, setListSeason] = useState(1);
    
    // Server key chosen by the user; null = the first one the backend lists.
    const [server, setServer] = useState(null);

    const { data: mediaDetails, isSuccess: isDetailsSuccess, isError: isDetailsError, refetch: refetchDetails } = useFetchById(mediaType, streamId);
    
    // 2. Fetch episodes based on the dropdown list selection, NOT what is currently playing
    const { data: episodeList = [], isSuccess: isEpisodesSuccess } = useFetchSeasonEpisodes(streamId, listSeason, isSeries); 
    
    const { data: similar } = useRecommendations(mediaType, streamId);
    usePageTitle(mediaDetails?.title);

    const playerRef = useRef(null);
    const timerRef = useRef(null);
    const hasSavedRef = useRef(false);

    const { save, getById } = useContinueWatching();

    // 3. Playback URLs come from the backend for what is playing
    const { servers, preferredAudio, error: sourcesError } = useStreamingSources({
        mediaType,
        id: streamId,
        season: playingSeason,
        episode: playingEpisode,
    });
    const active = useMemo(
        () => servers.find((s) => s.key === server) ?? servers[0] ?? null,
        [servers, server]
    );
    const src = active?.url ?? "";

    // Resume a series at the episode last watched, once per title, unless the
    // user already picked an episode. (State adjusted during render, not in an effect.)
    const [resumedFor, setResumedFor] = useState(null);
    const lastWatched = isSeries ? getById(streamId, mediaType) : null;
    if (lastWatched && resumedFor !== streamId) {
        setResumedFor(streamId);
        if (lastWatched.season && lastWatched.episode) {
            setPlayingSeason(lastWatched.season);
            setPlayingEpisode(lastWatched.episode);
            setListSeason(lastWatched.season);
        }
        if (lastWatched.server) setServer(lastWatched.server);
    }

    const contextLabel = isSeries ? `S${playingSeason} · E${playingEpisode}` : "Movie";

    // 4. Update handlers to manage the states independently
    const handleSeasonChange = useCallback((seasonNumber) => {
        // Only change the UI list. Do NOT touch the playing episode.
        setListSeason(seasonNumber);
    }, []);

    const handlePlay = useCallback((seasonNumber, episodeNumber) => {
        // When a user actually clicks an episode, update both the player and the list
        setResumedFor(streamId);
        setPlayingSeason(seasonNumber);
        setPlayingEpisode(episodeNumber);
        setListSeason(seasonNumber);

        if (typeof window !== "undefined" && window.innerWidth < 768) {
            playerRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "start",
            });
        }
    }, [streamId]);

    const seriesData = useMemo(
        () => ({
            seasons:
                mediaDetails?.seasonList?.map((seasonData) => ({
                    id: seasonData.id,
                    number: seasonData.seasonNumber,
                    name: seasonData.name,
                    posterUrl: seasonData.posterUrl,
                    episodeCount: seasonData.episodeCount,
                    episodes:
                        seasonData.seasonNumber === listSeason // Populate episodes for the viewed list
                            ? episodeList
                            : [],
                })) ?? [],
        }),
        [mediaDetails, listSeason, episodeList]
    );

    // The episode after the one playing, moving on to the next season when one ends.
    const next = useMemo(() => {
        const seasons = mediaDetails?.seasonList ?? [];
        const at = seasons.findIndex((s) => s.seasonNumber === playingSeason);
        if (!isSeries || at < 0) return null;
        if (playingEpisode < seasons[at].episodeCount) return { season: playingSeason, episode: playingEpisode + 1 };
        const following = seasons[at + 1];
        return following?.episodeCount ? { season: following.seasonNumber, episode: 1 } : null;
    }, [mediaDetails, isSeries, playingSeason, playingEpisode]);

    // 5. Update save effect to use playing tracking
    useEffect(() => {
        if (!isDetailsSuccess || !mediaDetails) return;

        hasSavedRef.current = false;
        clearTimeout(timerRef.current);

        timerRef.current = setTimeout(() => {
            if (hasSavedRef.current) return;

            save({
                id: mediaDetails.id,
                title: mediaDetails.title || mediaDetails.name,
                posterUrl: mediaDetails.posterUrl,
                posterPath: mediaDetails.posterPath,
                server: active?.key,
                mediaType,
                year: mediaDetails.year,
                genres: mediaDetails.genres ?? [],
                ...(isSeries && { season: playingSeason, episode: playingEpisode }),
            });

            hasSavedRef.current = true;
        }, MIN_WATCH_TIME);

        return () => clearTimeout(timerRef.current);
    }, [streamId, playingSeason, playingEpisode, isDetailsSuccess, isSeries, mediaType]);

    const shellCls = "mx-auto flex w-full flex-col gap-4 sm:gap-5 lg:h-[calc(100vh-130px)] lg:gap-4 lg:overflow-hidden";
    const rowCls = `flex flex-col gap-4 lg:min-h-0 ${isSeries ? "lg:flex-1 lg:flex-row lg:gap-5" : "lg:flex-1"}`;
    const leftCls = `flex w-full flex-col gap-4 ${isSeries ? "lg:w-[70%] lg:min-w-[520px] lg:shrink-0" : "lg:min-h-0 lg:flex-1"}`;
    const rightCls = "scroll-hide w-full lg:min-w-[280px] lg:flex-1 lg:overflow-y-auto";

    if (!isDetailsSuccess) {
        if (isDetailsError) {
            return (
                <Notice
                    title="Couldn't open this title"
                    action={
                        <div className="flex flex-wrap justify-center gap-3">
                            <button onClick={() => refetchDetails()} className={primaryPill}>Try again</button>
                            <Link to="/" className={ghostPill}>Go to Home</Link>
                        </div>
                    }
                >
                    It may have been removed, or the server isn't answering.
                </Notice>
            );
        }
        return (
            <div className="flex flex-col gap-4" role="status" aria-label="Loading">
                <Skeleton className="h-10 w-56" rounded="rounded-full" />
                <Skeleton className="aspect-video w-full lg:aspect-auto lg:h-[60vh]" rounded="rounded-2xl sm:rounded-[2rem]" />
            </div>
        );
    }

    return (
        <div className="text-foreground">
            <div className={shellCls}>
                <div className="flex items-center gap-3 lg:shrink-0">
                    <Link
                        to={`/find/${mediaType}/${streamId}`}
                        aria-label={`Back to ${mediaDetails.title}`}
                        className="glass-panel grid h-11 w-11 shrink-0 place-items-center rounded-full outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-primary/70"
                    >
                        <ArrowLeft className="h-5 w-5" />
                    </Link>
                    <div className="min-w-0 flex-1">
                        <h1 className="truncate text-lg font-bold tracking-tight sm:text-xl">{mediaDetails.title}</h1>
                        <p className="truncate text-xs text-muted-foreground sm:text-sm">
                            {[isSeries ? `Season ${playingSeason}, episode ${playingEpisode}` : null, mediaDetails.year, mediaDetails.genres.slice(0, 2).join(" / ")].filter(Boolean).join(" · ")}
                        </p>
                    </div>
                    {next && (
                        <button onClick={() => handlePlay(next.season, next.episode)} className={`${ghostPill} shrink-0`}>
                            <SkipForward className="h-4 w-4" />
                            <span className="sm:hidden">Next</span>
                            <span className="hidden sm:inline">Next episode</span>
                        </button>
                    )}
                </div>
                <div className={rowCls}>
                    <div className={leftCls}>
                        <div
                            ref={playerRef}
                            className="scroll-mt-4 lg:flex-1 lg:min-h-0"
                        >
                            {sourcesError && (
                                <p className="mb-2 rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-300">
                                    Couldn't load streaming servers. Check that the backend is running.
                                </p>
                            )}
                            <VideoFrame
                                src={src}
                                serverName={active?.name ?? "Loading"}
                                contextLabel={contextLabel}
                                fill
                            />
                        </div>

                        <div className="lg:shrink-0">
                            <ServerSelector
                                key={preferredAudio}
                                defaultCategory={preferredAudio}
                                servers={servers}
                                value={active?.key ?? null}
                                onChange={setServer}
                            />
                        </div>
                    </div>

                    <AnimatePresence>
                        {isSeries && (
                            <motion.div
                                key="episodes-col"
                                initial={{ opacity: 0, x: 18 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: 18 }}
                                transition={{ duration: 0.4, ease: EASE }}
                                className={rightCls}
                            >
                                <EpisodesSection
                                    series={seriesData}
                                    listSeason={listSeason}
                                    playingSeason={playingSeason}
                                    playingEpisode={playingEpisode}
                                    onSeasonChange={handleSeasonChange}
                                    onPlay={handlePlay}
                                />
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>

            <div className="w-full pb-12 pt-6">
                <CommentsSection
                    key={`${mediaType}-${streamId}`}
                    mediaType={mediaType}
                    tmdbId={streamId}
                    title={mediaDetails?.title}
                    similar={similar}
                />
            </div>
        </div>
    );
}