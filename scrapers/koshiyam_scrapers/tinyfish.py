"""TinyFish web agent API (https://docs.tinyfish.ai): an agent that opens a site in a browser, follows a goal written
in plain language and returns structured JSON. Used for the weekly deals of chains without an open price feed
(sources/deals.py). The key is TINYFISH_API_KEY (GitHub secret) or, when that is not set, the Supabase Vault secret
koshiyam_tinyfish_api_key; without either the deals source is skipped.
"""

from __future__ import annotations

import logging
import os
import time
from dataclasses import dataclass
from typing import Any, Self

import httpx

log = logging.getLogger(__name__)

AGENT_URL = "https://agent.tinyfish.ai/v1"
VAULT_NAME = "koshiyam_tinyfish_api_key"  # fallback location of the key: Supabase Vault (see run.ingest_deals)
DONE = {"COMPLETED", "FAILED", "CANCELLED"}


class TinyFishError(RuntimeError):
    pass


@dataclass(frozen=True)
class RunResult:
    run_id: str
    status: str
    result: Any
    error: str | None
    steps: int


def api_key() -> str | None:
    return (os.getenv("TINYFISH_API_KEY") or "").strip() or None


def _json_object(resp: httpx.Response, what: str) -> dict[str, Any]:
    """The response body as a JSON object; anything else (an HTML error page, a list) is a TinyFishError, which
    callers treat as a transient failure of that one request."""
    try:
        data = resp.json()
    except ValueError as exc:
        raise TinyFishError(f"{what}: the response is not JSON") from exc
    if not isinstance(data, dict):
        raise TinyFishError(f"{what}: the response is not a JSON object")
    return data


class TinyFish:
    def __init__(self, key: str, transport: httpx.BaseTransport | None = None, timeout: float = 60.0) -> None:
        self._client = httpx.Client(headers={"X-API-Key": key, "Content-Type": "application/json"},
                                    timeout=timeout, transport=transport)

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> Self:
        return self

    def __exit__(self, *exc) -> None:
        self.close()

    def start(self, url: str, goal: str, output_schema: dict | None = None) -> str:
        """Starts an agent run in the background and returns its id."""
        body: dict[str, Any] = {"url": url, "goal": goal}
        if output_schema:
            body["output_schema"] = output_schema
        resp = self._client.post(f"{AGENT_URL}/automation/run-async", json=body)
        if resp.status_code >= 400:
            raise TinyFishError(f"HTTP {resp.status_code} starting a run on {url}: {resp.text[:300]}")
        data = _json_object(resp, f"starting a run on {url}")
        if data.get("error") or not data.get("run_id"):
            raise TinyFishError(f"run on {url} not started: {data.get('error')}")
        return data["run_id"]

    def get(self, run_id: str) -> RunResult:
        resp = self._client.get(f"{AGENT_URL}/runs/{run_id}")
        if resp.status_code >= 400:
            raise TinyFishError(f"HTTP {resp.status_code} reading run {run_id}")
        data = _json_object(resp, f"reading run {run_id}")
        error = data.get("error")
        if isinstance(error, dict):
            error = error.get("message") or str(error)
        try:
            steps = int(data.get("num_of_steps") or 0)
        except (TypeError, ValueError):
            steps = 0
        return RunResult(run_id, str(data.get("status", "")).upper(), data.get("result"), error, steps)

    def wait_all(self, run_ids: list[str], timeout_s: float = 1800, poll_s: float = 15) -> dict[str, RunResult]:
        """Polls the runs until each finishes or the time is up; unfinished ones are cancelled and reported TIMEOUT."""
        results: dict[str, RunResult] = {}
        deadline = time.monotonic() + timeout_s
        while len(results) < len(run_ids) and time.monotonic() < deadline:
            for run_id in run_ids:
                if run_id in results:
                    continue
                try:
                    run = self.get(run_id)
                except (httpx.HTTPError, TinyFishError) as exc:
                    log.warning("TinyFish run %s: %s", run_id, exc)
                    continue
                if run.status in DONE:
                    results[run_id] = run
            if len(results) < len(run_ids):
                time.sleep(poll_s)
        for run_id in run_ids:
            if run_id not in results:
                try:
                    self._client.post(f"{AGENT_URL}/runs/{run_id}/cancel")
                except httpx.HTTPError:
                    pass
                results[run_id] = RunResult(run_id, "TIMEOUT", None, "did not finish in time", 0)
        return results
