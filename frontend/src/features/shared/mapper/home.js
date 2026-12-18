import { tmdbImage } from "../../../api/images";
import { GENRES } from "../constants/helper";


export const trendingMapper = (item,media_type) => ({
    id: item.id,
    type: item.media_type??media_type??"NA",
    title: item.title ?? item.name,
    originalTitle: item.original_title ?? item.original_name,
    overview: item.overview,
    posterUrl: tmdbImage(item.poster_path, "w342"),
    posterPath: item.poster_path ?? null,
    backdropUrl: tmdbImage(item.backdrop_path, "w1920"),
    releaseDate: item.release_date ?? item.first_air_date,
    year: (item.release_date ?? item.first_air_date)?.slice(0, 4),
    rating: Number(item.vote_average).toFixed(1),
    voteCount: item.vote_count,
    popularity: item.popularity,
    genresIds: item.genre_ids,
    genres: (item.genre_ids ?? []).map((id) => GENRES[id] ?? id),
    language: item.original_language, 
    adult: item.adult,
    country: item.origin_country ?? []
});

export const searchMapper = (item) => ({
    id: item.id,
    type: item.media_type??"NA",
    title: item.title ?? item.name,
    originalTitle: item.original_title ?? item.original_name,
    overview: item.overview,
    posterUrl: tmdbImage(item.poster_path, "w342"),
    posterPath: item.poster_path ?? null,
    backdropUrl: tmdbImage(item.backdrop_path, "w1920"),
    releaseDate: item.release_date ?? item.first_air_date,
    year: (item.release_date ?? item.first_air_date)?.slice(0, 4),
    rating: item.vote_average,
    voteCount: item.vote_count,
    popularity: item.popularity,
    genresIds: item.genre_ids,
    genres: (item.genre_ids ?? []).map((id) => GENRES[id] ?? id),
    language: item.original_language, 
    adult: item.adult,
    country: item.origin_country ?? []
});