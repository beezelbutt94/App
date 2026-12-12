"""Polite HTTP fetching: identifies itself, honours robots.txt, rate-limits and retries.

A Playwright fallback renders pages that only populate offers with JavaScript. An
outbound proxy can be configured with SCRAPER_PROXY_URL (e.g. for running from a
residential-IP-friendly egress); the pipeline does not try to evade bot protection —
if a retailer blocks us, the run is marked failed and the app uses baseline prices.
"""

from __future__ import annotations

import logging
import os
import time
import urllib.robotparser
from typing import Self
from urllib.parse import urlsplit

import httpx

log = logging.getLogger(__name__)

DEFAULT_USER_AGENT = "KoShiYamPriceBot/1.0 (+https://koshiyam.app/bot; price comparison for consumers)"


def user_agent(setting: str | None) -> str:
    """An empty setting (a blank line copied from .env.example, an unset secret) means the default, never a blank header."""
    return (setting or "").strip() or DEFAULT_USER_AGENT


USER_AGENT = user_agent(os.getenv("SCRAPER_USER_AGENT"))
MIN_INTERVAL_S = float(os.getenv("SCRAPER_MIN_INTERVAL_S", "2.0"))


class FetchError(RuntimeError):
    pass


class PoliteClient:
    def __init__(self, timeout: float = 60.0, retries: int = 3) -> None:
        proxy = os.getenv("SCRAPER_PROXY_URL") or None
        self._client = httpx.Client(
            timeout=timeout,
            follow_redirects=True,
            headers={"User-Agent": USER_AGENT, "Accept-Language": "bg,en;q=0.8"},
            proxy=proxy,
        )
        self._retries = retries
        self.via_proxy = proxy is not None
        self.bytes_downloaded = 0  # every response body, robots.txt included (for the admin cost panel)
        self._last_request: dict[str, float] = {}
        self._robots: dict[str, urllib.robotparser.RobotFileParser | None] = {}

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> Self:
        return self

    def __exit__(self, *exc) -> None:
        self.close()

    def allowed(self, url: str) -> bool:
        """Whether robots.txt lets our user agent fetch this URL (for agents that visit it on our behalf)."""
        return self._allowed(url)

    def _allowed(self, url: str) -> bool:
        parts = urlsplit(url)
        host = f"{parts.scheme}://{parts.netloc}"
        if host not in self._robots:
            parser = urllib.robotparser.RobotFileParser()
            try:
                resp = self._client.get(f"{host}/robots.txt", timeout=15)
                self.bytes_downloaded += len(resp.content)
                if resp.status_code in (404, 410):
                    self._robots[host] = None  # explicitly absent robots.txt => allowed
                elif resp.status_code >= 400:
                    # Access denial, rate limits and outages are not evidence of permission.
                    parser.parse(["User-agent: *", "Disallow: /"])
                    self._robots[host] = parser
                    log.warning("robots.txt for %s returned HTTP %d; skipping this host", host, resp.status_code)
                else:
                    parser.parse(resp.text.splitlines())
                    self._robots[host] = parser
            except httpx.HTTPError:
                parser.parse(["User-agent: *", "Disallow: /"])
                self._robots[host] = parser
                log.warning("robots.txt for %s could not be checked; skipping this host", host)
        parser = self._robots[host]
        return parser is None or parser.can_fetch(USER_AGENT, url)

    def _throttle(self, url: str) -> None:
        host = urlsplit(url).netloc
        wait = MIN_INTERVAL_S - (time.monotonic() - self._last_request.get(host, 0.0))
        if wait > 0:
            time.sleep(wait)
        self._last_request[host] = time.monotonic()

    def get(self, url: str, respect_robots: bool = True, *, headers: dict[str, str] | None = None) -> httpx.Response:
        if respect_robots and not self._allowed(url):
            raise FetchError(f"robots.txt disallows {url}")
        last_exc: Exception | None = None
        for attempt in range(1, self._retries + 1):
            self._throttle(url)
            try:
                resp = self._client.get(url, headers=headers)
                self.bytes_downloaded += len(resp.content)
                if resp.status_code in (429, 500, 502, 503, 504):
                    raise FetchError(f"HTTP {resp.status_code} for {url}")
                resp.raise_for_status()
                return resp
            except (httpx.HTTPError, FetchError) as exc:
                last_exc = exc
                log.warning("fetch %s failed (attempt %d/%d): %s", url, attempt, self._retries, exc)
                time.sleep(2 ** attempt)
        raise FetchError(f"giving up on {url}: {last_exc}")


def fetch_rendered(url: str, wait_selector: str, timeout_ms: int = 45_000,
                   *, cookies: dict[str, str] | None = None) -> str:
    """Render a JavaScript-heavy page with headless Chromium and return its HTML."""
    from playwright.sync_api import sync_playwright  # optional dependency

    proxy = os.getenv("SCRAPER_PROXY_URL")
    with sync_playwright() as p:
        browser = p.chromium.launch(proxy={"server": proxy} if proxy else None)
        try:
            page = browser.new_page(user_agent=USER_AGENT, locale="bg-BG")
            if cookies:
                page.context.add_cookies([{"name": name, "value": value, "url": url} for name, value in cookies.items()])
            page.goto(url, wait_until="domcontentloaded", timeout=timeout_ms)
            page.wait_for_selector(wait_selector, timeout=timeout_ms)
            return page.content()
        finally:
            browser.close()
