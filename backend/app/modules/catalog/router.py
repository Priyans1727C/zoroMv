"""TMDB proxy endpoints.

    GET /tmdb/{endpoint}?{params}     -> TMDB's JSON response, unchanged
    GET /images/{size}/{file_name}    -> the image bytes from TMDB's CDN

The frontend calls these exactly as it would call TMDB, minus the api key:
    https://api.themoviedb.org/3/movie/550?language=en-US
    ->  /api/v1/tmdb/movie/550?language=en-US
    https://image.tmdb.org/t/p/w500/abc.jpg
    ->  /api/v1/images/w500/abc.jpg
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import StreamingResponse
from starlette.background import BackgroundTask

from app.api.deps import SettingsDep, TMDBDep
from app.common.rate_limit import rate_limit
from app.modules.catalog.service import CatalogService

router = APIRouter(tags=["tmdb"])

# TMDB image paths are content-addressed (a new image gets a new file name),
# so browsers and CDNs can keep them for a year.
IMAGE_CACHE_CONTROL = "public, max-age=31536000, immutable"

# Upstream headers worth passing on for an image; everything else is dropped.
IMAGE_HEADERS = ("content-type", "etag", "last-modified")


def get_catalog_service(tmdb: TMDBDep, settings: SettingsDep) -> CatalogService:
    return CatalogService(tmdb, settings)


# Room for fast browsing (a page is ~10 calls and ~100 posters), not for copying the catalog
# through our TMDB key and bandwidth.
API_LIMIT = Depends(rate_limit("tmdb", limit=300, window_seconds=60))
IMAGE_LIMIT = Depends(rate_limit("image", limit=1500, window_seconds=60))

CatalogServiceDep = Annotated[CatalogService, Depends(get_catalog_service)]


@router.get(
    "/tmdb/{endpoint:path}",
    dependencies=[API_LIMIT],
    summary="Proxy a TMDB v3 endpoint",
    description="Forwards a read-only TMDB v3 request with the server's api key and "
    "returns TMDB's JSON response unchanged. Example: `/tmdb/movie/popular?page=2`.",
)
async def proxy_tmdb(endpoint: str, request: Request, service: CatalogServiceDep) -> Response:
    result = await service.proxy(endpoint, request.query_params.multi_items())
    upstream = result.response

    headers = {"X-Cache": "HIT" if upstream.cache_hit else "MISS"}
    # Only successful responses may be cached by the browser.
    headers["Cache-Control"] = f"public, max-age={result.cache_ttl}" if upstream.ok else "no-store"

    return Response(
        content=upstream.body,
        status_code=upstream.status_code,
        media_type="application/json",
        headers=headers,
    )


@router.get(
    "/images/{size}/{file_name}",
    dependencies=[IMAGE_LIMIT],
    summary="Proxy a TMDB image",
    description="Streams an image from TMDB's CDN. `size` is a TMDB size such as "
    "`w342`, `w500`, `w1280` or `original`.",
    response_class=StreamingResponse,
)
async def proxy_image(size: str, file_name: str, service: CatalogServiceDep) -> StreamingResponse:
    upstream = await service.open_image(size, file_name)

    headers = {name: upstream.headers[name] for name in IMAGE_HEADERS if name in upstream.headers}
    headers["Cache-Control"] = IMAGE_CACHE_CONTROL
    # aiter_bytes() undoes any gzip/br encoding, so the upstream length is only
    # still correct when the body was not encoded (the normal case for images).
    if "content-length" in upstream.headers and "content-encoding" not in upstream.headers:
        headers["Content-Length"] = upstream.headers["content-length"]

    return StreamingResponse(
        upstream.aiter_bytes(),
        headers=headers,
        background=BackgroundTask(upstream.aclose),
    )
