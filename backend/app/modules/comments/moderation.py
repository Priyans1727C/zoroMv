"""Light-touch text moderation for comments.

Profanity is *masked*, not rejected: "what the f**k" still posts, so people
aren't blocked by false positives, but slurs and swearing don't show in full.
Matching is case-insensitive on whole words (and common suffixes), so words
that merely contain a listed word ("class", "Scunthorpe") are untouched.

This is a baseline. Reports from users (see the report endpoints) and the admin
queue handle what a word list can't.
"""

import re

# Kept short on purpose: common swearing and slurs. Extend as needed.
BLOCKED_WORDS: frozenset[str] = frozenset(
    {
        "fuck",
        "fucker",
        "fucking",
        "motherfucker",
        "shit",
        "bullshit",
        "bitch",
        "bastard",
        "asshole",
        "dick",
        "cunt",
        "slut",
        "whore",
        "faggot",
        "fag",
        "nigger",
        "nigga",
        "retard",
        "chutiya",
        "madarchod",
        "bhenchod",
        "behenchod",
    }
)

_PATTERN = re.compile(
    r"\b("
    + "|".join(sorted(map(re.escape, BLOCKED_WORDS), key=len, reverse=True))
    + r")(s|es|ed|er|ers|ing)?\b",
    re.IGNORECASE,
)


def _mask(match: re.Match[str]) -> str:
    word = match.group(0)
    return word[0] + "*" * (len(word) - 1) if len(word) > 1 else "*"


def mask_profanity(text: str) -> str:
    return _PATTERN.sub(_mask, text)
