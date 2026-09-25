"""The egress proxy: the only way out for the browser and the robots.txt fetch.

For every connection (so for every page, subresource and redirect hop) it:

  1. accepts only CONNECT host:port (HTTPS, WebSockets) or an absolute-form http:// request;
  2. refuses ports other than 80 and 443, internal host names and single-label names;
  3. resolves the name ONCE and refuses unless every address is public (policy.py);
  4. connects to one of exactly those addresses (DNS is pinned: the name is never resolved
     again for this connection, so a rebinding answer cannot swap in a private address
     between the check and the connection);
  5. caps connection time, idle time and bytes.

Plain-HTTP requests carry "Connection: close" upstream, so every request is checked on its
own connection. Refusals are 403 responses carrying X-ActEvidence-Egress: denied and are
logged as JSON (host, port, reason; never paths or query strings).

Standard library only. Run it with `python -m actevidence_engine.egress`.
"""

from __future__ import annotations

import asyncio
import json
import socket
import sys
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Protocol
from urllib.parse import urlsplit

from actevidence_engine.egress.policy import (
    hostname_refusal,
    is_public_ip,
    normalise_host,
    parse_ip,
    port_refusal,
)

DENIED_HEADER = "X-ActEvidence-Egress"
_HOP_BY_HOP = {"connection", "keep-alive", "proxy-connection", "proxy-authorization", "proxy-authenticate", "te", "trailer", "upgrade"}


@dataclass(frozen=True)
class Limits:
    header_bytes: int = 16 * 1024
    header_timeout_s: float = 10.0
    resolve_timeout_s: float = 5.0
    connect_timeout_s: float = 10.0
    idle_timeout_s: float = 30.0
    lifetime_s: float = 120.0
    response_bytes: int = 25 * 1024 * 1024  # per connection, upstream to client
    connections: int = 256


DEFAULT_LIMITS = Limits()


class Resolver(Protocol):
    async def resolve(self, host: str, port: int) -> list[str]: ...


class SystemResolver:
    async def resolve(self, host: str, port: int) -> list[str]:
        infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM, proto=socket.IPPROTO_TCP)
        return list(dict.fromkeys(info[4][0] for info in infos))


class Denied(Exception):
    def __init__(self, reason: str, status: int = 403):
        super().__init__(reason)
        self.reason, self.status = reason, status


@dataclass
class Decision:
    host: str
    port: int
    addresses: list[str] = field(default_factory=list)


def _log_json(record: dict) -> None:
    print(json.dumps(record, separators=(",", ":")), file=sys.stderr, flush=True)


class EgressProxy:
    def __init__(
        self,
        resolver: Resolver | None = None,
        *,
        ip_allowed: Callable[[object], bool] = is_public_ip,
        test_allow_hosts: frozenset[str] = frozenset(),
        limits: Limits = DEFAULT_LIMITS,
        log: Callable[[dict], None] = _log_json,
        connect: Callable[[str, int], Awaitable[tuple[asyncio.StreamReader, asyncio.StreamWriter]]] | None = None,
    ):
        """`ip_allowed` and `connect` exist for tests. `test_allow_hosts` is for the end-to-end test
        stack only: exact names under the reserved .test domain (RFC 6761; never public) served by a
        fixture container, whose private address is accepted. Anything else in it is ignored."""
        self.resolver = resolver or SystemResolver()
        self.ip_allowed = ip_allowed
        self.limits = limits
        self.log = log
        self.test_allow_hosts = frozenset(h for h in map(normalise_host, test_allow_hosts) if h.endswith(".test"))
        self._connect = connect or (lambda ip, port: asyncio.open_connection(ip, port))
        self._slots = asyncio.Semaphore(limits.connections)

    async def serve(self, host: str, port: int) -> asyncio.base_events.Server:
        if self.test_allow_hosts:
            self.log(
                {
                    "event": "egress.test_allow_hosts",
                    "hosts": sorted(self.test_allow_hosts),
                    "warning": "test-only exception active; never set EGRESS_TEST_ALLOW_HOSTS in production",
                }
            )
        return await asyncio.start_server(self.handle, host, port, limit=self.limits.header_bytes)

    # ---- policy -----------------------------------------------------------------------------

    async def check(self, raw_host: str, port: int) -> Decision:
        host = normalise_host(raw_host)
        if (refusal := port_refusal(port)) is not None:
            raise Denied(refusal)
        test_host = host in self.test_allow_hosts
        if not test_host and (refusal := hostname_refusal(host)) is not None:
            raise Denied(refusal)
        literal = parse_ip(host)
        if literal is not None:
            addresses = [str(literal)]
        else:
            try:
                addresses = await asyncio.wait_for(self.resolver.resolve(host, port), self.limits.resolve_timeout_s)
            except (TimeoutError, OSError):
                raise Denied("unresolvable") from None
        if not addresses:
            raise Denied("unresolvable")
        if not test_host:
            parsed = [parse_ip(a) for a in addresses]
            if any(p is None or not self.ip_allowed(p) for p in parsed):
                # Every address must be public: a mixed answer is how rebinding is usually set up.
                raise Denied("non-public address")
        return Decision(host, port, addresses)

    async def open_pinned(self, d: Decision) -> tuple[asyncio.StreamReader, asyncio.StreamWriter, str]:
        last: Exception | None = None
        for ip in d.addresses:  # only the addresses that were checked; the name is not resolved again
            try:
                reader, writer = await asyncio.wait_for(self._connect(ip, d.port), self.limits.connect_timeout_s)
                return reader, writer, ip
            except (TimeoutError, OSError) as e:
                last = e
        raise Denied(f"connect failed: {type(last).__name__}", status=502)

    # ---- protocol ---------------------------------------------------------------------------

    async def handle(self, client_r: asyncio.StreamReader, client_w: asyncio.StreamWriter) -> None:
        if self._slots.locked():
            await self._deny(client_w, Denied("too many connections", status=503), None, None)
            return
        async with self._slots:
            host = port = None
            try:
                head = await asyncio.wait_for(client_r.readuntil(b"\r\n\r\n"), self.limits.header_timeout_s)
                method, target, headers = _parse_head(head)
                if method == "CONNECT":
                    host, port = _split_authority(target)
                    d = await self.check(host, port)
                    up_r, up_w, ip = await self.open_pinned(d)
                    client_w.write(b"HTTP/1.1 200 Connection established\r\n\r\n")
                    await client_w.drain()
                else:
                    url = urlsplit(target)
                    if url.scheme != "http" or not url.hostname:
                        raise Denied("absolute http:// URL or CONNECT required", status=400)
                    host, port = url.hostname, url.port or 80
                    d = await self.check(host, port)
                    up_r, up_w, ip = await self.open_pinned(d)
                    up_w.write(_rewrite(method, url, headers))
                    await up_w.drain()
                self.log({"event": "egress", "decision": "allow", "method": method, "host": d.host, "port": d.port, "ip": ip})
                await self._pipe(client_r, client_w, up_r, up_w)
            except Denied as e:
                await self._deny(client_w, e, host, port)
            except asyncio.IncompleteReadError as e:
                if e.partial.strip():  # a connection closed before sending anything (a health check) is not logged
                    await self._deny(client_w, Denied("bad request", status=400), host, port)
            except (TimeoutError, asyncio.LimitOverrunError, ValueError):
                await self._deny(client_w, Denied("bad request", status=400), host, port)
            except (ConnectionError, OSError):
                pass
            finally:
                client_w.close()

    async def _deny(self, w: asyncio.StreamWriter, e: Denied, host: str | None, port: int | None) -> None:
        self.log({"event": "egress", "decision": "deny", "host": host and normalise_host(host), "port": port, "reason": e.reason})
        body = e.reason.encode()
        reason = {400: "Bad Request", 403: "Forbidden", 502: "Bad Gateway", 503: "Service Unavailable"}[e.status]
        try:
            w.write(
                f"HTTP/1.1 {e.status} {reason}\r\n{DENIED_HEADER}: denied\r\nContent-Type: text/plain\r\n"
                f"Content-Length: {len(body)}\r\nConnection: close\r\n\r\n".encode()
                + body
            )
            await w.drain()
        except (ConnectionError, OSError):
            pass

    async def _pipe(self, client_r, client_w, up_r, up_w) -> None:
        deadline = time.monotonic() + self.limits.lifetime_s

        async def copy(src: asyncio.StreamReader, dst: asyncio.StreamWriter, cap: int | None) -> None:
            sent = 0
            try:
                while True:
                    left = deadline - time.monotonic()
                    if left <= 0:
                        return
                    chunk = await asyncio.wait_for(src.read(64 * 1024), min(left, self.limits.idle_timeout_s))
                    if not chunk:
                        return
                    sent += len(chunk)
                    if cap is not None and sent > cap:
                        return
                    dst.write(chunk)
                    await dst.drain()
            except (TimeoutError, ConnectionError, OSError):
                return

        tasks = [asyncio.create_task(copy(client_r, up_w, None)), asyncio.create_task(copy(up_r, client_w, self.limits.response_bytes))]
        # When either direction ends (closed, idle, over the cap or past the lifetime), end both.
        await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        up_w.close()


def _parse_head(head: bytes) -> tuple[str, str, list[tuple[str, str]]]:
    lines = head.decode("latin-1").split("\r\n")
    parts = lines[0].split(" ")
    if len(parts) != 3 or not parts[2].startswith("HTTP/1."):
        raise ValueError("bad request line")
    headers = []
    for line in lines[1:]:
        if not line:
            continue
        name, sep, value = line.partition(":")
        if not sep or not name or name != name.strip():
            raise ValueError("bad header")
        headers.append((name, value.strip()))
    return parts[0].upper(), parts[1], headers


def _split_authority(target: str) -> tuple[str, int]:
    url = urlsplit("//" + target)
    if not url.hostname or url.port is None or url.path or url.username:
        raise ValueError("CONNECT needs host:port")
    return url.hostname, url.port


def _rewrite(method: str, url, headers: list[tuple[str, str]]) -> bytes:
    """Origin-form request with the proxy's own headers removed and Connection: close, so a client
    cannot send a second request, to another host, over this upstream connection."""
    path = (url.path or "/") + (f"?{url.query}" if url.query else "")
    keep = [(k, v) for k, v in headers if k.lower() not in _HOP_BY_HOP and k.lower() != "host"]
    host = url.hostname if url.port in (None, 80) else f"{url.hostname}:{url.port}"
    if ":" in (url.hostname or "") and not host.startswith("["):
        host = f"[{url.hostname}]" if url.port in (None, 80) else f"[{url.hostname}]:{url.port}"
    lines = [f"{method} {path} HTTP/1.1", f"Host: {host}", *(f"{k}: {v}" for k, v in keep), "Connection: close"]
    return ("\r\n".join(lines) + "\r\n\r\n").encode("latin-1")


async def run(listen: str, test_allow_hosts: frozenset[str]) -> None:
    host, _, port = listen.rpartition(":")
    proxy = EgressProxy(test_allow_hosts=test_allow_hosts)
    server = await proxy.serve(host or "0.0.0.0", int(port))
    _log_json({"event": "egress.listening", "listen": listen})
    async with server:
        await server.serve_forever()
