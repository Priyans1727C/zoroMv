"""MongoDB document shape for the streaming_servers collection, and URL template rules.

A server is stored as two URL templates. Placeholders are filled by plain text
substitution (never str.format, which can reach object attributes), and only
these names are allowed:

    {id}       TMDB id of the movie or show
    {season}   season number   (tv only)
    {episode}  episode number  (tv only)
"""

import re
from datetime import datetime
from enum import StrEnum
from typing import Annotated
from urllib.parse import urlsplit

from pydantic import AfterValidator, BaseModel, Field, StringConstraints

from app.common.utils import utcnow

PLACEHOLDER_PATTERN = re.compile(r"\{([a-z_]+)\}")

MOVIE_PLACEHOLDERS = frozenset({"id"})
TV_PLACEHOLDERS = frozenset({"id", "season", "episode"})


class ServerCategory(StrEnum):
    """Which audio track the server is known for. `all` shows under every tab."""

    SUB = "sub"
    DUB = "dub"
    ALL = "all"


def _check_template(template: str, allowed: frozenset[str]) -> str:
    parts = urlsplit(template)
    if parts.scheme != "https" or not parts.netloc:
        raise ValueError("must be an absolute https:// URL")

    used = set(PLACEHOLDER_PATTERN.findall(template))
    if unknown := used - allowed:
        raise ValueError(f"unknown placeholder(s): {', '.join(sorted(unknown))}")
    if missing := allowed - used:
        raise ValueError(f"missing placeholder(s): {', '.join(sorted(missing))}")
    return template


def _movie_template(template: str) -> str:
    return _check_template(template, MOVIE_PLACEHOLDERS)


def _tv_template(template: str) -> str:
    return _check_template(template, TV_PLACEHOLDERS)


MovieTemplate = Annotated[str, AfterValidator(_movie_template)]
TvTemplate = Annotated[str, AfterValidator(_tv_template)]
ServerKey = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{1,39}$")]


class StreamingServer(BaseModel):
    """One embed provider, as stored in MongoDB (`key` is unique)."""

    key: ServerKey
    name: Annotated[str, StringConstraints(min_length=1, max_length=40, strip_whitespace=True)]
    category: ServerCategory = ServerCategory.SUB
    movie_url_template: MovieTemplate
    tv_url_template: TvTemplate
    enabled: bool = True
    priority: int = Field(default=100, ge=0, description="Lower shows first")
    latency_ms: int | None = Field(default=None, ge=0, description="Display hint only")
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)

    def build_url(self, tmdb_id: int, season: int | None = None, episode: int | None = None) -> str:
        if season is None or episode is None:
            values = {"id": tmdb_id}
            template = self.movie_url_template
        else:
            values = {"id": tmdb_id, "season": season, "episode": episode}
            template = self.tv_url_template

        # Templates were validated, so every placeholder has a value here.
        return PLACEHOLDER_PATTERN.sub(lambda m: str(values[m.group(1)]), template)
