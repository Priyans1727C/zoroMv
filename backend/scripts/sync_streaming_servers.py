"""Syncs the built-in streaming servers (app/modules/streaming/providers.py) into MongoDB.

Run from backend/:
    python -m scripts.sync_streaming_servers              # add missing servers
    python -m scripts.sync_streaming_servers --overwrite  # also reset existing ones

Servers that exist only in the database are never touched. To hide a server,
set `enabled: false` on its document instead of deleting it.
"""

import argparse
import asyncio
from collections import Counter

from app.core.config import get_settings
from app.db import mongo
from app.modules.streaming.providers import DEFAULT_SERVERS
from app.modules.streaming.repository import StreamingServerRepository


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--overwrite", action="store_true", help="reset existing servers too")
    args = parser.parse_args()

    db = await mongo.connect(get_settings())
    try:
        repository = StreamingServerRepository(db)
        results = Counter()
        for server in DEFAULT_SERVERS:
            outcome = await repository.upsert(server, overwrite=args.overwrite)
            results[outcome] += 1
            print(f"  {server.key:<12} {outcome}")
        print(", ".join(f"{count} {outcome}" for outcome, count in sorted(results.items())))
    finally:
        await mongo.close()


if __name__ == "__main__":
    asyncio.run(main())
