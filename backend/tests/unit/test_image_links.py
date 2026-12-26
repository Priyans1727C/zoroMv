"""Picture links: only real images, and never an address inside our own network."""

import socket

import httpx
import pytest

from app.core.exceptions import BadRequestError
from app.integrations import image_links
from app.integrations.image_links import NOT_AN_IMAGE, UNREACHABLE, require_image

PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 20
LINK = "https://pics.test/me.png"


@pytest.fixture(autouse=True)
def dns(monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    """Host -> address. The real lookup is only used for hosts that aren't listed."""
    hosts = {"pics.test": "93.184.215.14", "inside.test": "10.0.0.5"}
    real = socket.getaddrinfo

    def lookup(host, port, *args, **kwargs):
        return real(hosts.get(host, host), port, *args, **kwargs)

    monkeypatch.setattr(socket, "getaddrinfo", lookup)
    return hosts


def serve(body: bytes = PNG, content_type: str = "image/png", status: int = 200, **headers: str):
    headers = {"content-type": content_type, **headers}
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(status, headers=headers, content=body)

    transport = httpx.MockTransport(handler)
    return transport, seen


@pytest.mark.parametrize(
    "body",
    [
        PNG,
        b"\xff\xd8\xff\xe0" + b"\0" * 20,
        b"GIF89a" + b"\0" * 20,
        b"RIFF\0\0\0\0WEBPVP8 ",
        b"\0\0\0\x20ftypavif\0\0",
    ],
)
async def test_pictures_are_accepted_from_the_checked_address(body: bytes) -> None:
    transport, seen = serve(body)
    await require_image(LINK, transport)

    [request] = seen
    assert request.url.host == "93.184.215.14" and request.headers["host"] == "pics.test"
    assert request.extensions["sni_hostname"] == "pics.test"


@pytest.mark.parametrize(
    ("body", "content_type"),
    [
        (b"<!doctype html><script>alert(1)</script>", "text/html"),
        (b"<!doctype html><script>alert(1)</script>", "image/png"),  # lies about its type
        (PNG, "text/html"),
        (b"<svg onload='alert(1)'></svg>", "image/svg+xml"),
        (b"", "image/png"),
    ],
)
async def test_anything_else_is_refused(body: bytes, content_type: str) -> None:
    with pytest.raises(BadRequestError) as error:
        await require_image(LINK, serve(body, content_type)[0])
    assert error.value.message == NOT_AN_IMAGE


@pytest.mark.parametrize(
    "link",
    [
        "http://pics.test/me.png",
        "https://pics.test:8443/me.png",
        "https://user:pw@pics.test/me.png",
        "https://inside.test/me.png",
        "https://localhost/me.png",
        "https://127.0.0.1/me.png",
        "https://2130706433/me.png",  # 127.0.0.1 as one number
        "https://169.254.169.254/latest/meta-data",
        "https://[::1]/me.png",
    ],
)
async def test_unsafe_addresses_are_never_contacted(link: str) -> None:
    transport, seen = serve()
    with pytest.raises(BadRequestError):
        await require_image(link, transport)
    assert seen == []


async def test_redirects_are_checked_too() -> None:
    transport, seen = serve(status=302, location="https://inside.test/me.png")
    with pytest.raises(BadRequestError):
        await require_image(LINK, transport)
    assert len(seen) == 1

    transport, seen = serve(status=302, location="/again")
    with pytest.raises(BadRequestError):
        await require_image(LINK, transport)
    assert len(seen) == image_links.MAX_REDIRECTS + 1


async def test_missing_and_huge_pictures_are_refused() -> None:
    with pytest.raises(BadRequestError, match="Couldn't open") as error:
        await require_image(LINK, serve(status=404)[0])
    assert error.value.message == UNREACHABLE
    huge = serve(**{"content-length": str(image_links.MAX_BYTES + 1)})[0]
    with pytest.raises(BadRequestError, match="too big"):
        await require_image(LINK, huge)


async def test_an_address_that_is_down_is_skipped(monkeypatch: pytest.MonkeyPatch) -> None:
    async def two_addresses(host: str) -> list[str]:
        return ["93.184.215.14", "93.184.215.15"]

    monkeypatch.setattr(image_links, "_public_addresses", two_addresses)
    tried: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        tried.append(request.url.host)
        if len(tried) == 1:
            raise httpx.ConnectTimeout("down")
        return httpx.Response(200, headers={"content-type": "image/png"}, content=PNG)

    await require_image(LINK, httpx.MockTransport(handler))
    assert tried == ["93.184.215.14", "93.184.215.15"]
