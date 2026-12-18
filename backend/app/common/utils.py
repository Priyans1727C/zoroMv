"""Pure utility functions (slugify, time helpers)."""

import re
import unicodedata
from datetime import UTC, datetime


def utcnow() -> datetime:
    """Timezone-aware 'now' in UTC. Use this instead of datetime.now()/utcnow()."""
    return datetime.now(UTC)


def slugify(text: str) -> str:
    """'Avengers: Endgame' -> 'avengers-endgame'."""
    normalized = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", normalized.lower()).strip("-")
