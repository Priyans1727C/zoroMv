"""Built-in embed providers, moved here from frontend/src/mockData/playesHelper.js.

These are only the *defaults*. The live list is the `streaming_servers`
collection: it is filled from here the first time the app starts on an empty
database, and after that it can be edited directly (Atlas UI / mongosh) or
re-synced with `python -m scripts.sync_streaming_servers`.

The `color`/`theme` query params carry the site accent colour (#2dd4bf).
"""

from app.modules.streaming.models import ServerCategory, StreamingServer

THEME = "2dd4bf"

DEFAULT_SERVERS: tuple[StreamingServer, ...] = (
    StreamingServer(
        key="videasy",
        name="Videasy",
        priority=10,
        latency_ms=31,
        movie_url_template=(
            f"https://player.videasy.net/movie/{{id}}?color={THEME}&overlay=true&autoPlay=true"
        ),
        tv_url_template=(
            f"https://player.videasy.net/tv/{{id}}/{{season}}/{{episode}}"
            f"?color={THEME}&autoPlay=true"
        ),
    ),
    StreamingServer(
        key="vidking",
        name="Vidking",
        priority=20,
        latency_ms=28,
        movie_url_template=f"https://www.vidking.net/embed/movie/{{id}}?color={THEME}&autoPlay=true",
        tv_url_template=(
            f"https://www.vidking.net/embed/tv/{{id}}/{{season}}/{{episode}}"
            f"?color={THEME}&autoPlay=true&nextEpisode=true&episodeSelector=true"
        ),
    ),
    StreamingServer(
        key="vidfast",
        name="VidFast",
        priority=30,
        latency_ms=35,
        movie_url_template=f"https://vidfast.vc/movie/{{id}}?theme={THEME}&autoPlay=true",
        tv_url_template=(
            f"https://vidfast.vc/tv/{{id}}/{{season}}/{{episode}}"
            f"?theme={THEME}&autoPlay=true&nextButton=true&autoNext=true"
        ),
    ),
    StreamingServer(
        key="111movies",
        name="111movies",
        priority=40,
        latency_ms=50,
        movie_url_template="https://111movies.net/movie/{id}",
        tv_url_template="https://111movies.net/tv/{id}/{season}/{episode}",
    ),
    StreamingServer(
        key="peachify",
        name="peachify",
        priority=50,
        latency_ms=70,
        movie_url_template="https://peachify.pro/embed/movie/{id}",
        tv_url_template="https://peachify.pro/embed/tv/{id}/{season}/{episode}",
    ),
    StreamingServer(
        key="streamvault",
        name="StreamVault",
        priority=60,
        latency_ms=42,
        movie_url_template="https://streamvaultsrc.click/embed/movie/{id}",
        tv_url_template="https://streamvaultsrc.click/embed/tv/{id}/{season}/{episode}",
    ),
    StreamingServer(
        key="screenscape",
        name="SCREENSCAPE",
        category=ServerCategory.ALL,
        priority=70,
        latency_ms=45,
        movie_url_template="https://flix.screenscape.me/embed?tmdb={id}&type=movie&lan=hindi",
        tv_url_template=(
            "https://flix.screenscape.me/embed?tmdb={id}&type=tv&s={season}&e={episode}&lan=hindi"
        ),
    ),
)
