"""Checks that MongoDB and TMDB are reachable with the current .env settings.

Run from backend/:
    python -m scripts.check_connections
    python -m scripts.check_connections --init-db   # also creates the database
"""

import argparse
import asyncio
import sys

import httpx
from pymongo import AsyncMongoClient
from pymongo.errors import CollectionInvalid, PyMongoError

from app.core.config import get_settings

# Creating any collection is what makes MongoDB actually create the database.
INITIAL_COLLECTION = "users"


async def check_mongo(init_db: bool) -> bool:
    settings = get_settings()
    client = AsyncMongoClient(
        settings.mongodb_uri.get_secret_value(),
        serverSelectionTimeoutMS=10_000,
    )
    try:
        await client.admin.command("ping")
        print("[ok]   MongoDB: ping succeeded")

        db = client[settings.mongodb_db_name]
        if init_db:
            try:
                await db.create_collection(INITIAL_COLLECTION)
                print(f"[ok]   MongoDB: created '{settings.mongodb_db_name}.{INITIAL_COLLECTION}'")
            except CollectionInvalid:
                print(f"[ok]   MongoDB: '{settings.mongodb_db_name}' already initialised")

        names = await db.list_collection_names()
        print(f"[info] MongoDB: database '{db.name}' collections = {sorted(names) or 'none yet'}")
        return True
    except PyMongoError as exc:
        print(f"[fail] MongoDB: {exc.__class__.__name__}: {exc}")
        return False
    finally:
        await client.close()


async def check_tmdb() -> bool:
    settings = get_settings()
    async with httpx.AsyncClient(
        base_url=settings.tmdb_base_url,
        timeout=settings.tmdb_timeout_seconds,
        params={"api_key": settings.tmdb_api_key.get_secret_value()},
    ) as client:
        try:
            response = await client.get("/trending/movie/day")
        except httpx.HTTPError as exc:
            print(f"[fail] TMDB: {exc.__class__.__name__}: {exc}")
            return False

    if response.status_code != 200:
        print(f"[fail] TMDB: HTTP {response.status_code} {response.text[:200]}")
        return False

    top = response.json()["results"][0]
    print(f"[ok]   TMDB: trending works (top today: {top.get('title') or top.get('name')})")
    return True


async def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--init-db", action="store_true", help="create the database if missing")
    args = parser.parse_args()

    results = await asyncio.gather(check_mongo(args.init_db), check_tmdb())
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
