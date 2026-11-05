"""No-cost validation of structured provider request shape and usage accounting."""
import json

import httpx
import pytest

from koshiyam_scrapers.promo_provider import AnthropicPromoParser
from koshiyam_scrapers.promotion_hash import FlyerItem

URL = "https://www.kaufland.bg/aktualni-predlozheniya/oferti.html"


def test_strict_schema_config_secret_header_and_bounded_calls():
    recorded = []
    captured = []

    def server(req):
        captured.append(req)
        assert req.url == httpx.URL("https://api.anthropic.com/v1/messages")
        body = json.loads(req.content)
        assert body["model"] == "verified-fast-model"
        assert body["output_config"]["format"]["type"] == "json_schema"
        assert body["output_config"]["format"]["schema"]["additionalProperties"] is False
        assert len(body["messages"]) == 1
        return httpx.Response(200, json={
            "stop_reason": "end_turn", "usage": {"input_tokens": 100, "output_tokens": 50},
            "content": [{"type": "text", "text": json.dumps({"items": [{"digest": "a" * 64}]})}],
        })

    worker = AnthropicPromoParser(api_key="secret-api-key-injected", model="verified-fast-model",
                                  transport=httpx.MockTransport(server),
                                  record_usage=lambda model, inp, out: recorded.append((model, inp, out)))
    try:
        result = worker([("a" * 64, FlyerItem("kaufland", URL, "Сирене 400 г 2.49 €"))])
    finally:
        worker.close()
    assert result == [{"digest": "a" * 64}]
    assert recorded == [("verified-fast-model", 100, 50)]
    assert len(captured) == 1
    assert captured[0].headers["x-api-key"] == "secret-api-key-injected"
    assert "secret-api-key-injected" not in captured[0].content.decode()


def test_rejects_unfinished_or_unstructured_output_and_never_records_success_usage():
    called = []
    parser = AnthropicPromoParser(api_key="dummy-api-key-for-test", model="verified-premium-model",
                                  transport=httpx.MockTransport(lambda _: httpx.Response(200, json={
                                      "stop_reason": "max_tokens", "content": [], "usage": {},
                                  })), record_usage=lambda *a: called.append(a))
    try:
        with pytest.raises(ValueError, match="finish"):
            parser([("b" * 64, FlyerItem("kaufland", URL, "Чай 1.29 €"))])
    finally:
        parser.close()
    assert called == []


def test_missing_provider_settings_and_large_batch_fail_before_provider_call():
    with pytest.raises(ValueError):
        AnthropicPromoParser(api_key="short", model="")
    parser = AnthropicPromoParser(api_key="dummy-api-key-for-test", model="verified-model",
                                  transport=httpx.MockTransport(lambda _: pytest.fail("no request expected")))
    try:
        with pytest.raises(ValueError):
            parser([("a" * 64, FlyerItem("kaufland", URL, "test"))] * 21)
    finally:
        parser.close()
