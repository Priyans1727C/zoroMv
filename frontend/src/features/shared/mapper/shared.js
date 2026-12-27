import { tmdbImage } from "../../../api/images";
import { CalendarDays, Clock, Film, Star, Tv } from "lucide-react";
import { GENRES } from "../constants/helper";






const dollars = (amount) =>
    amount ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(amount) : null;
const monthYear = (date) =>
    date ? new Date(date).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : null;
const languageName = (code) =>
    code ? new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code : null;

export const cardDetailMapper = (item,media_type="movie") => ({
    id: item.id,
    type: item.media_type ??media_type ,
    title: item.title ?? item.name,
    originalTitle: item.original_title ?? item.original_name,
    overview: item.overview,
    posterUrl: tmdbImage(item.poster_path, "w500"),
    posterPath: item.poster_path ?? null,
    backdropUrl: tmdbImage(item.backdrop_path, "w1920"),
    releaseDate: item.release_date ?? item.first_air_date,
    year: (item.release_date ?? item.first_air_date)?.slice(0, 4),
    rating: item.vote_average?.toFixed(1),
    voteCount: item.vote_count,
    popularity: item.popularity,
    genresIds: item.genres?.map((genre) => genre.id) ?? [],
    genres:  item.genres?.map((genre) => genre.name) ??item.genre_ids?.map((id) => GENRES[id] ?? id) ??[],
    language: item.original_language, 
    adult: item.adult,
    country: item.origin_country ?? [],
    runtime: item.runtime ?? 0 , //  `${Math.floor(item.runtime / 60)}h ${(item.runtime % 60).toString().padStart(2, "0")}m`: "N/A",
    userScore: Math.round(item.vote_average * 10),

     seasonList: (item.seasons ?? []).sort((a, b) => a.season_number - b.season_number).filter((season) => season.season_number > 0)
                                                .map((season) => ({
                                                id: season.id,
                                                seasonNumber: season.season_number,
                                                name: season.name,
                                                posterUrl: tmdbImage(season.poster_path, "w500"),
                                                episodeCount: season.episode_count,
                                                })),

                                                
    // Facts TMDB doesn't have are left out rather than shown as "N/A".
    stats: (media_type === "tv"
        ? [
            { k: "Seasons", v: item.number_of_seasons },
            { k: "Episodes", v: item.number_of_episodes },
            { k: "Language", v: languageName(item.original_language) },
            { k: "First aired", v: monthYear(item.first_air_date) },
            { k: "Status", v: item.status },
            { k: "Network", v: item.networks?.[0]?.name },
        ]
        : [
            { k: "Released", v: monthYear(item.release_date) },
            { k: "Language", v: languageName(item.original_language) },
            { k: "Budget", v: dollars(item.budget) },
            { k: "Box office", v: dollars(item.revenue) },
            { k: "Status", v: item.status !== "Released" && item.status },
        ]
    ).filter((stat) => stat.v).slice(0, 4),

    movieMeta: [
        { icon: Star, label: item.vote_average ? item.vote_average.toFixed(1) : null, primary: true },
        { icon: CalendarDays, label: (item.release_date || item.first_air_date)?.slice(0, 4) },
        { icon: media_type === "tv" ? Tv : Film, label: media_type === "tv" ? "Series" : "Movie" },
        { icon: Clock, label: media_type === "tv"
            ? item.number_of_seasons && `${item.number_of_seasons} season${item.number_of_seasons === 1 ? "" : "s"}`
            : item.runtime && (item.runtime < 60 ? `${item.runtime}m` : `${Math.floor(item.runtime / 60)}h ${item.runtime % 60}m`) },
    ].filter((meta) => meta.label),
});


export const episodeMapper = (item) => ({
    id: item.id,
    episodeNumber: item.episode_number,
    name: item.name,
    overview: item.overview,
    runtime: item.runtime,
    episodePosterUrl: tmdbImage(item.still_path, "w227_and_h127_face"),   
    watched: false,
});



export const castMapper = (cast) => ({
    id: cast.id,
    name: cast.name,
    gender: cast.gender,
    role: cast.known_for_department,
    character: cast.character,
    profileImageUrl: tmdbImage(cast.profile_path, "w185"),
});



