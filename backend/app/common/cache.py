"""A small in-process TTL + LRU cache.

Good enough for a single API process. When we run several workers or
instances, swap it for Redis behind the same get/set interface (Phase 7).
"""

import time
from collections import OrderedDict
from typing import Any


class TTLCache:
    """Entries expire after their TTL; the least recently used are evicted when full.

    All access happens on the event loop thread, so no locking is needed.
    """

    def __init__(self, max_entries: int) -> None:
        self.max_entries = max_entries
        self._data: OrderedDict[str, tuple[float, Any]] = OrderedDict()

    def get(self, key: str) -> Any | None:
        entry = self._data.get(key)
        if entry is None:
            return None

        expires_at, value = entry
        if expires_at < time.monotonic():
            del self._data[key]
            return None

        self._data.move_to_end(key)  # mark as recently used
        return value

    def set(self, key: str, value: Any, ttl_seconds: float) -> None:
        self._data[key] = (time.monotonic() + ttl_seconds, value)
        self._data.move_to_end(key)
        while len(self._data) > self.max_entries:
            self._data.popitem(last=False)

    def clear(self) -> None:
        self._data.clear()

    def __len__(self) -> int:
        return len(self._data)
