"""SSRF protection: the egress proxy and its address policy, against real sockets.

Two local HTTP servers stand in for the internet: "public" on 127.0.0.2 and "internal" on
127.0.0.3. The proxy runs with its real policy, except that 127.0.0.2 counts as public (and
only that address). Names resolve through a fake resolver, so DNS answers, rebinding
included, are under the test's control. The internal server records every request it gets:
the SSRF tests assert it got none. Ports stay 80/443 in every URL; the proxy's connect hook
maps them to the test servers' ephemeral ports.
"""

from __future__ import annotations

import asyncio
import http.client
import http.server
import json
import os
import socket
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest

from actevidence_engine.art50.politeness import fetcher
from actevidence_engine.egress.policy import hostname_refusal, is_public_ip, port_refusal
from actevidence_engine.egress.proxy import DENIED_HEADER, EgressProxy, Limits

PUBLIC_IP, INTERNAL_IP = "127.0.0.2", "127.0.0.3"
FIXTURES = Path(__file__).parent / "fixtures" / "art50"


# ---- policy -----------------------------------------------------------------------------------

BLOCKED = [
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.1.1",
    "169.254.169.254",
    "169.254.170.2",
    "100.64.0.1",
    "100.100.100.200",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "192.0.2.10",
    "198.18.0.1",
    "240.0.0.1",
    "192.0.0.192",
    "::1",
    "::",
    "fd00::1",
    "fd00:ec2::254",
    "fe80::1",
    "ff02::1",
    "2001:db8::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "64:ff9b::a9fe:a9fe",
    "64:ff9b:1::1",
    "2002:c0a8:0101::1",
    "2001::1",
    "fec0::1",
    "::127.0.0.1",
    "3fff::1",
]
ALLOWED = ["93.184.216.34", "1.1.1.1", "2606:4700:4700::1111", "::ffff:93.184.216.34", "64:ff9b::5db8:d822", "2002:5db8:d822::1"]


@pytest.mark.parametrize("ip", BLOCKED)
def test_non_public_addresses_are_blocked(ip):
    assert not is_public_ip(ip)


@pytest.mark.parametrize("ip", ALLOWED)
def test_public_addresses_are_allowed(ip):
    assert is_public_ip(ip)


@pytest.mark.parametrize(
    "host",
    [
        "localhost",
        "a.localhost",
        "printer.local",
        "metadata.google.internal",
        "api",
        "postgres",
        "metadata",
        "router.lan",
        "x.home.arpa",
        "169.254.169.254",
        "[::1]",
    ],
)
def test_internal_names_are_refused_before_lookup(host):
    assert hostname_refusal(host) is not None


def test_ports():
    assert port_refusal(80) is None and port_refusal(443) is None
    for p in (None, 22, 8080, 5432, 6379, 0):
        assert port_refusal(p) is not None


# ---- harness ----------------------------------------------------------------------------------


class Recorder(http.server.BaseHTTPRequestHandler):
    """Serves the fixture sites and a few test endpoints; records every request."""

    log: list[tuple[str, dict]] = []

    def log_message(self, *args):
        pass

    def do_GET(self):  # noqa: N802
        type(self).log.append((self.path, dict(self.headers)))
        u = urlsplit(self.path)
        q = parse_qs(u.query)
        if u.path == "/redirect":
            self._send(302, b"", {"Location": q["to"][0]})
        elif u.path == "/big":
            self._send(200, b"x" * 1_000_000)
        elif u.path == "/slow":
            time.sleep(3)
            self._send(200, b"late")
        elif u.path == "/ssrf-page":
            self._send(200, SSRF_PAGE.encode(), {"Content-Type": "text/html"})
        else:
            # Only files inside the fixtures: a path like /../../x must not escape them.
            root = os.path.realpath(FIXTURES)
            target = os.path.realpath(os.path.join(root, u.path.lstrip("/")))
            if target.startswith(root + os.sep):
                f = Path(target)
            elif target == root:
                f = FIXTURES
            else:
                self._send(404, b"not a fixture")
                return
            if f.is_dir():
                f = f / "index.html"
            if f.is_file():
                ctype = "text/html" if f.suffix == ".html" else "text/plain"
                self._send(200, f.read_bytes(), {"Content-Type": ctype})
            else:
                self._send(200, b"ok " + self.path.encode())

    def _send(self, code, body, headers=None):
        self.send_response(code)
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


SSRF_PAGE = """<!doctype html><html><body><h1>hostile page</h1>
<img src="http://internal.test/img.png"><img src="http://169.254.169.254/latest/meta-data/">
<iframe src="http://10.0.0.1/"></iframe><iframe src="http://rebind.test/frame"></iframe>
<script>
fetch('http://internal.test/fetch').catch(() => {});
fetch('http://[::1]/v6').catch(() => {});
fetch('http://127.0.0.1:5432/').catch(() => {});
new Image().src = 'http://localhost/beacon';
</script></body></html>"""


def _server(ip: str):
    handler = type(f"Rec{ip.replace('.', '')}", (Recorder,), {"log": []})
    httpd = http.server.ThreadingHTTPServer((ip, 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, handler.log


class FakeResolver:
    def __init__(self, answers: dict[str, list]):
        self.answers = answers
        self.calls: list[str] = []

    async def resolve(self, host: str, port: int) -> list[str]:
        self.calls.append(host)
        a = self.answers.get(host)
        if a is None:
            raise OSError("NXDOMAIN")
        return list(a.pop(0)) if a and isinstance(a[0], list) else list(a)


class Harness:
    def __init__(self, limits: Limits = Limits()):
        self.public, self.public_log = _server(PUBLIC_IP)
        self.internal, self.internal_log = _server(INTERNAL_IP)
        self.ports = {PUBLIC_IP: self.public.server_address[1], INTERNAL_IP: self.internal.server_address[1]}
        self.resolver = FakeResolver(
            {
                "public.test": [PUBLIC_IP],
                "internal.test": [INTERNAL_IP],
                # DNS rebinding: public on the first lookup, internal on every later one.
                "rebind.test": [[PUBLIC_IP]] + [[INTERNAL_IP]] * 50,
                "mixed.test": [PUBLIC_IP, INTERNAL_IP],
            }
        )
        self.connected: list[tuple[str, int]] = []
        self.decisions: list[dict] = []
        self.proxy = EgressProxy(
            self.resolver,
            ip_allowed=lambda ip: str(ip) == PUBLIC_IP or is_public_ip(ip),
            limits=limits,
            log=self.decisions.append,
            connect=self._connect,
        )
        self.loop = asyncio.new_event_loop()
        started = threading.Event()

        async def boot():
            self.server = await self.proxy.serve("127.0.0.1", 0)
            started.set()

        threading.Thread(target=lambda: (self.loop.run_until_complete(boot()), self.loop.run_forever()), daemon=True).start()
        started.wait(5)
        self.url = f"http://127.0.0.1:{self.server.sockets[0].getsockname()[1]}"

    async def _connect(self, ip: str, port: int):
        self.connected.append((ip, port))
        # Ports 80/443 are real in the policy; here they map to the test servers' ephemeral ports.
        return await asyncio.open_connection(ip, self.ports.get(ip, 9))

    def fetch(self, url: str) -> tuple[int, bytes, dict]:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({"http": self.url, "https": self.url}))
        try:
            with opener.open(url, timeout=10) as r:
                return r.status, r.read(), dict(r.headers)
        except urllib.error.HTTPError as e:
            return e.code, e.read(), dict(e.headers)

    def raw(self, request: bytes, then: bytes = b"") -> bytes:
        """Sends `request` (and `then`, once the proxy has answered), and reads until the proxy closes."""
        host, port = self.url.removeprefix("http://").split(":")
        with socket.create_connection((host, int(port)), timeout=10) as s:
            s.sendall(request)
            reply = s.recv(65536)
            if then:
                s.sendall(then)
            while chunk := s.recv(65536):
                reply += chunk
            return reply

    def denied_hosts(self) -> set[str]:
        return {d["host"] for d in self.decisions if d.get("decision") == "deny"}

    def close(self):
        self.loop.call_soon_threadsafe(self.server.close)
        self.public.shutdown()
        self.internal.shutdown()


@pytest.fixture
def h():
    harness = Harness()
    yield harness
    harness.close()


def test_fixture_server_serves_only_the_fixtures():
    httpd, _ = _server("127.0.0.1")
    try:
        for path in ("/../../test_egress.py", "/%2e%2e/%2e%2e/test_egress.py"):
            conn = http.client.HTTPConnection("127.0.0.1", httpd.server_address[1], timeout=5)
            conn.request("GET", path)
            body = conn.getresponse().read()
            conn.close()
            assert b"class Recorder" not in body, path
    finally:
        httpd.shutdown()


# ---- the proxy -------------------------------------------------------------------------------


def test_public_http_goes_through(h):
    status, body, _ = h.fetch("http://public.test/hello")
    assert status == 200 and body == b"ok /hello"
    path, headers = h.public_log[-1]
    assert path == "/hello" and headers.get("Connection") == "close"
    assert not any(k.lower().startswith("proxy-") for k in headers)


def test_connect_tunnel_to_public(h):
    reply = h.raw(
        b"CONNECT public.test:443 HTTP/1.1\r\nHost: public.test:443\r\n\r\n", b"GET /tunnel HTTP/1.1\r\nHost: public.test\r\nConnection: close\r\n\r\n"
    )
    assert reply.startswith(b"HTTP/1.1 200") and b"ok /tunnel" in reply


@pytest.mark.parametrize(
    "url",
    [
        "http://internal.test/secret",  # a name that resolves to a private address
        "http://10.0.0.1/",
        "http://169.254.169.254/latest/meta-data/iam/security-credentials/",  # cloud metadata
        "http://100.100.100.200/latest/meta-data/",  # Alibaba metadata (CGNAT range)
        "http://[::1]/",
        "http://[fd00:ec2::254]/latest/meta-data/",  # AWS metadata over IPv6 (ULA)
        "http://[::ffff:169.254.169.254]/",
        "http://localhost/",
        "http://api/v1/engine/jobs/claim",  # a compose service name
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://public.test:8080/",  # a public host on a port other than 80/443
        "http://nowhere.test/",  # does not resolve
    ],
)
def test_non_public_destinations_are_refused(h, url):
    status, _, headers = h.fetch(url)
    assert status in (403, 400) and headers.get(DENIED_HEADER) == "denied"
    assert h.internal_log == []


@pytest.mark.parametrize("target", ["internal.test:443", "10.0.0.1:443", "169.254.169.254:80", "public.test:22", "[::1]:443", "mixed.test:443"])
def test_connect_to_non_public_is_refused(h, target):
    reply = h.raw(f"CONNECT {target} HTTP/1.1\r\nHost: {target}\r\n\r\n".encode())
    assert reply.startswith(b"HTTP/1.1 403") and DENIED_HEADER.encode() in reply
    assert h.internal_log == []


@pytest.mark.parametrize("to", ["http://internal.test/secret", "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "http://127.0.0.1/", "http://api/"])
def test_redirect_to_a_private_address_is_refused_at_the_next_hop(h, to):
    """The public site answers 302 to an internal URL. The redirect is followed by the client (here the
    robots.txt fetcher the scanner uses), so the next hop is a new proxy request, checked again."""
    fetch = fetcher(h.url)
    with pytest.raises(urllib.error.URLError, match="egress"):
        fetch(f"http://public.test/redirect?to={to}")
    assert h.public_log[-1][0].startswith("/redirect")
    assert h.internal_log == []


def test_dns_rebinding_cannot_reach_the_internal_address(h):
    """rebind.test answers with a public address first and a private one afterwards."""
    status, body, _ = h.fetch("http://rebind.test/first")
    assert status == 200 and body == b"ok /first"
    status, _, headers = h.fetch("http://rebind.test/second")
    assert status == 403 and headers.get(DENIED_HEADER) == "denied"
    assert h.internal_log == []


def test_dns_is_pinned_one_lookup_per_connection_and_only_checked_addresses_are_dialled(h):
    """The check and the connection use the same answer: the proxy never resolves twice, so a rebinding
    answer between the check and the connect is impossible."""
    h.resolver.calls.clear()
    h.fetch("http://public.test/pinned")
    assert h.resolver.calls == ["public.test"]
    assert h.connected[-1] == (PUBLIC_IP, 80)
    assert {ip for ip, _ in h.connected} <= {PUBLIC_IP}


def test_mixed_public_and_private_answer_is_refused(h):
    status, _, _ = h.fetch("http://mixed.test/")
    assert status == 403 and h.internal_log == [] and "mixed.test" in h.denied_hosts()


def test_only_absolute_http_or_connect(h):
    assert h.raw(b"GET / HTTP/1.1\r\nHost: public.test\r\n\r\n").startswith(b"HTTP/1.1 400")
    assert h.raw(b"GET ftp://public.test/ HTTP/1.1\r\nHost: public.test\r\n\r\n").startswith(b"HTTP/1.1 400")
    assert h.raw(b"GET gopher://127.0.0.3:70/ HTTP/1.1\r\n\r\n").startswith(b"HTTP/1.1 400")
    assert h.raw(b"garbage\r\n\r\n").startswith(b"HTTP/1.1 400")
    assert h.internal_log == []


def test_host_header_cannot_redirect_the_connection(h):
    """The connection goes to the checked host; a Host header naming another host changes nothing."""
    reply = h.raw(b"GET http://public.test/hh HTTP/1.1\r\nHost: internal.test\r\n\r\n")
    assert b"ok /hh" in reply and h.internal_log == []


def test_denials_are_logged_without_paths(h):
    h.fetch("http://internal.test/some/secret/path?token=abc")
    deny = [d for d in h.decisions if d.get("decision") == "deny"][-1]
    assert deny["host"] == "internal.test" and "secret" not in json.dumps(deny) and "token" not in json.dumps(deny)


def test_response_size_is_capped():
    h = Harness(Limits(response_bytes=100_000))
    try:
        reply = b""
        host, port = h.url.removeprefix("http://").split(":")
        with socket.create_connection((host, int(port)), timeout=10) as s:
            s.sendall(b"GET http://public.test/big HTTP/1.1\r\nHost: public.test\r\n\r\n")
            while chunk := s.recv(65536):
                reply += chunk
        assert 0 < len(reply) <= 100_000 + 65_536
    finally:
        h.close()


def test_idle_upstream_is_cut_off():
    h = Harness(Limits(idle_timeout_s=0.5))
    try:
        started = time.monotonic()
        with pytest.raises((urllib.error.URLError, ConnectionError, http.client.RemoteDisconnected)):
            h.fetch("http://public.test/slow")
        assert time.monotonic() - started < 2.5
    finally:
        h.close()


# ---- a real Chromium behind the proxy -----------------------------------------------------------------


@pytest.fixture(scope="module")
def chromium():
    pw = pytest.importorskip("playwright.sync_api")
    with pw.sync_playwright() as p:
        b = p.chromium.launch(headless=True, chromium_sandbox=True)
        yield b
        b.close()


@pytest.mark.browser
def test_hostile_page_in_chromium_cannot_reach_internal_addresses(h, chromium):
    """Subresources, frames, fetch() and redirects from a hostile page all go through the proxy, and
    none of them reaches the internal server, a metadata address or loopback."""
    ctx = chromium.new_context(proxy={"server": h.url, "bypass": "<-loopback>"})
    page = ctx.new_page()
    page.goto("http://public.test/ssrf-page", wait_until="load")
    page.wait_for_timeout(1500)
    try:
        page.goto("http://public.test/redirect?to=http://internal.test/after-redirect", timeout=10_000)
    except Exception:
        pass  # the refused hop surfaces as a navigation error
    ctx.close()
    assert h.internal_log == []
    denied = h.denied_hosts()
    for host in ("internal.test", "169.254.169.254", "10.0.0.1", "::1", "127.0.0.1", "localhost"):
        assert host in denied, f"{host} was not refused (denied: {sorted(d for d in denied if d)})"


@pytest.mark.browser
def test_a_full_scan_runs_through_the_proxy(h, chromium, tmp_path):
    """robots.txt and the page load both go through the proxy, and the scan still works."""
    from actevidence_engine.art50.politeness import RateLimiter
    from actevidence_engine.art50.scanner import Target, scan_site

    class ProxiedBrowser:
        def new_context(self, **kw):
            return chromium.new_context(proxy={"server": h.url, "bypass": "<-loopback>"}, **kw)

    t = Target("public.test", None, "http://public.test/intercom_fin_no_disclosure/", "http://public.test/intercom_fin_no_disclosure/robots.txt")
    rec = scan_site(ProxiedBrowser(), t, tmp_path, RateLimiter(interval=0.0), robots_fetch=fetcher(h.url), timeout_s=20)
    assert rec.status.value == "ok" and rec.widget_vendor == "intercom" and rec.disclosure.value == "absent"
    paths = [p for p, _ in h.public_log]
    assert "/intercom_fin_no_disclosure/robots.txt" in paths and "/intercom_fin_no_disclosure/" in paths


def test_harness_redirect_target_would_be_reachable_without_the_proxy(h):
    """Guards against a vacuous pass: the internal server is up and answers when asked directly."""
    port = h.ports[INTERNAL_IP]
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f"http://{INTERNAL_IP}:{port}/direct") as r:
        assert r.read() == b"ok /direct"
    assert h.internal_log[-1][0] == "/direct"


# ---- the test-only allowlist is refused outside an e2e build --------------------------------------


def test_test_allowlist_needs_the_e2e_build_marker(tmp_path):
    from actevidence_engine.egress.__main__ import test_allow_hosts

    marker = tmp_path / "egress-e2e-build"
    assert test_allow_hosts({}, marker) == frozenset()
    with pytest.raises(SystemExit) as refused:
        test_allow_hosts({"EGRESS_TEST_ALLOW_HOSTS": "shop.test"}, marker)
    assert refused.value.code == 2
    marker.write_text("e2e")
    assert test_allow_hosts({"EGRESS_TEST_ALLOW_HOSTS": "shop.test, Hostile.test"}, marker) == {"shop.test", "hostile.test"}


def test_the_allowlist_only_ever_accepts_test_names():
    proxy = EgressProxy(test_allow_hosts=frozenset({"shop.test", "api", "postgres", "example.com", "evil.test.example.com"}))
    assert proxy.test_allow_hosts == {"shop.test"}
