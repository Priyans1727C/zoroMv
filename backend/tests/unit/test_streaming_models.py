import pytest
from pydantic import ValidationError

from app.modules.streaming.models import StreamingServer
from app.modules.streaming.providers import DEFAULT_SERVERS

VALID = {
    "key": "example",
    "name": "Example",
    "movie_url_template": "https://example.com/movie/{id}",
    "tv_url_template": "https://example.com/tv/{id}/{season}/{episode}",
}


def make(**overrides: object) -> StreamingServer:
    return StreamingServer(**{**VALID, **overrides})


def test_default_servers_have_unique_keys_and_order() -> None:
    keys = [s.key for s in DEFAULT_SERVERS]
    priorities = [s.priority for s in DEFAULT_SERVERS]

    assert len(keys) == len(set(keys)) == 7
    assert priorities == sorted(priorities)


def test_builds_movie_url() -> None:
    assert make().build_url(550) == "https://example.com/movie/550"


def test_builds_episode_url() -> None:
    assert make().build_url(1399, season=2, episode=5) == "https://example.com/tv/1399/2/5"


def test_query_string_placeholders_are_filled() -> None:
    screenscape = next(s for s in DEFAULT_SERVERS if s.key == "screenscape")

    url = screenscape.build_url(1399, season=1, episode=3)

    assert url == "https://flix.screenscape.me/embed?tmdb=1399&type=tv&s=1&e=3&lan=hindi"


@pytest.mark.parametrize(
    ("field", "template", "reason"),
    [
        ("movie_url_template", "http://example.com/movie/{id}", "https"),
        ("movie_url_template", "/movie/{id}", "https"),
        ("movie_url_template", "https://example.com/movie/", "missing"),
        ("movie_url_template", "https://example.com/movie/{id}/{season}", "unknown"),
        ("tv_url_template", "https://example.com/tv/{id}/{season}", "missing"),
        ("tv_url_template", "https://example.com/tv/{id}/{season}/{episode}/{token}", "unknown"),
    ],
)
def test_rejects_bad_templates(field: str, template: str, reason: str) -> None:
    with pytest.raises(ValidationError, match=reason):
        make(**{field: template})


def test_format_tricks_are_not_evaluated() -> None:
    """Substitution is plain text: attribute access like {id.__class__} is never run."""
    server = make(movie_url_template="https://example.com/{id}?x={id.__class__}")

    assert server.build_url(7) == "https://example.com/7?x={id.__class__}"


@pytest.mark.parametrize("key", ["UPPER", "a", "has space", "-leading", "x" * 41])
def test_rejects_bad_keys(key: str) -> None:
    with pytest.raises(ValidationError):
        make(key=key)
