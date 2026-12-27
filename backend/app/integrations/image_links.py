"""Checks that a link a user typed really is a picture, by opening it.

The file name proves nothing, so this looks at the content. The address comes from a
stranger, so it must not let them reach our own network (SSRF): https on the default port
only, public IPv4 addresses only, and the connection goes to the exact address that was
checked, so DNS can't answer differently the second time. Redirects get the same checks.
"""

import asyncio
import socket
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from ipaddress import IPv4Address

import httpx

from app.core.exceptions import BadRequestError

TIMEOUT_SECONDS = 8  # for everything together, redirects included
CONNECT_SECONDS = 2  # per address: some sites have one that is down
MAX_ADDRESSES = 3
MAX_REDIRECTS = 3
MAX_BYTES = 5 * 1024 * 1024
HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; image-check)",
    "Accept": "image/*",
    "Accept-Encoding": "identity",
}

NOT_AN_IMAGE = (
    "That link isn't a picture. Use a direct link to a PNG, JPG, WebP, GIF or AVIF image."
)
UNREACHABLE = "Couldn't open that picture link. Check it and try again."


def is_image(start: bytes) -> bool:
    """Whether a file starting with these bytes is a picture. Not SVG: it can hold scripts."""
    return (
        start.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff", b"GIF87a", b"GIF89a"))
        or (start[:4] == b"RIFF" and start[8:12] == b"WEBP")
        or (start[4:8] == b"ftyp" and start[8:12] in (b"avif", b"avis"))
    )


async def _public_addresses(host: str) -> list[str]:
    found = await asyncio.get_running_loop().getaddrinfo(
        host, 443, family=socket.AF_INET, type=socket.SOCK_STREAM
    )
    addresses = [IPv4Address(entry[4][0]) for entry in found]
    if not addresses or any(not a.is_global or a.is_multicast for a in addresses):
        raise BadRequestError(UNREACHABLE)
    return [str(a) for a in addresses[:MAX_ADDRESSES]]


@asynccontextmanager
async def _open(url: httpx.URL, client: httpx.AsyncClient) -> AsyncIterator[httpx.Response]:
    """GET `url` from the first of its addresses that answers."""
    if url.scheme != "https" or url.port is not None or url.userinfo:
        raise BadRequestError(UNREACHABLE)
    host = url.raw_host.decode()
    response = None
    for address in await _public_addresses(host):
        request = client.build_request(
            "GET",
            url.copy_with(host=address),
            headers={**HEADERS, "Host": host},
            extensions={"sni_hostname": host},  # the certificate must still be the site's own
        )
        try:
            response = await client.send(request, stream=True)
            break
        except (httpx.ConnectError, httpx.ConnectTimeout):
            continue
    if response is None:
        raise BadRequestError(UNREACHABLE)
    try:
        yield response
    finally:
        await response.aclose()


async def _check(link: str, client: httpx.AsyncClient) -> None:
    url = httpx.URL(link)
    for _ in range(MAX_REDIRECTS + 1):
        async with _open(url, client) as response:
            if response.has_redirect_location:
                url = url.join(response.headers["location"])
                continue
            if response.status_code != 200:
                raise BadRequestError(UNREACHABLE)
            if not response.headers.get("content-type", "").lower().startswith("image/"):
                raise BadRequestError(NOT_AN_IMAGE)
            size = response.headers.get("content-length", "")
            if size.isdigit() and int(size) > MAX_BYTES:
                raise BadRequestError("That picture is too big. Use one under 5 MB.")
            start = b""
            async for chunk in response.aiter_bytes():
                start += chunk
                if len(start) >= 12:
                    break
            if not is_image(start):
                raise BadRequestError(NOT_AN_IMAGE)
            return
    raise BadRequestError(UNREACHABLE)


async def require_image(link: str, transport: httpx.AsyncBaseTransport | None = None) -> None:
    """Raises BadRequestError, with a message for the user, unless `link` opens a picture."""
    try:
        async with (
            asyncio.timeout(TIMEOUT_SECONDS),
            httpx.AsyncClient(
                transport=transport,
                trust_env=False,
                timeout=httpx.Timeout(TIMEOUT_SECONDS, connect=CONNECT_SECONDS),
            ) as client,
        ):
            await _check(link, client)
    except (httpx.HTTPError, httpx.InvalidURL, OSError, UnicodeError) as exc:  # TimeoutError too
        raise BadRequestError(UNREACHABLE) from exc
