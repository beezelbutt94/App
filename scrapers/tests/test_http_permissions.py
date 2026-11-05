import httpx
import pytest

from koshiyam_scrapers.http import FetchError, PoliteClient


def client_for(handler):
    client = PoliteClient()
    client._client.close()
    client._client = httpx.Client(transport=httpx.MockTransport(handler))
    return client


@pytest.mark.parametrize("status", [401, 403, 429, 500, 503])
def test_robots_denial_or_outage_never_allows_a_product_request(status):
    requests = []

    def handler(request):
        requests.append(request.url.path)
        assert request.url.path == "/robots.txt"
        return httpx.Response(status)

    with client_for(handler) as client:
        with pytest.raises(FetchError, match="robots.txt disallows"):
            client.get("https://retailer.example/offers")
        assert not client.allowed("https://retailer.example/other-offers")
    assert requests == ["/robots.txt"]


@pytest.mark.parametrize("failure", [httpx.ConnectError, httpx.ReadTimeout])
def test_failed_robots_lookup_does_not_become_permission_to_crawl(failure):
    def handler(request):
        assert request.url.path == "/robots.txt"
        raise failure("Robots unavailable", request=request)

    with client_for(handler) as client, pytest.raises(FetchError, match="robots.txt disallows"):
        client.get("https://retailer.example/offers")


@pytest.mark.parametrize("status", [404, 410])
def test_explicitly_absent_robots_keeps_public_offers_accessible(status):
    def handler(request):
        return httpx.Response(status if request.url.path == "/robots.txt" else 200, text="Public offers")

    with client_for(handler) as client:
        assert client.get("https://retailer.example/offers").text == "Public offers"


def test_published_robot_rules_still_allow_public_and_deny_private_paths():
    with client_for(lambda request: httpx.Response(200, text="User-agent: *\nDisallow: /private/\n")) as client:
        assert client.allowed("https://retailer.example/offers")
        assert not client.allowed("https://retailer.example/private/prices")
