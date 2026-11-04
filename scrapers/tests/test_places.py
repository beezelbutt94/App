import json
import os

import httpx
import pytest

from koshiyam_scrapers import geo

LIDL_VARNA = {
    "id": "ChIJlidl-varna-1",
    "displayName": {"text": "Lidl"},
    "formattedAddress": "бул. „Владислав Варненчик“ 186, 9000 Варна, България",
    "location": {"latitude": 43.2215, "longitude": 27.8853},
    "types": ["supermarket", "grocery_store", "store"],
    "businessStatus": "OPERATIONAL",
}


def test_place_must_be_the_chain_in_the_city():
    assert geo.place_matches("lidl", "Варна", LIDL_VARNA)
    assert not geo.place_matches("lidl", "Бургас", LIDL_VARNA)
    assert not geo.place_matches("kaufland", "Варна", LIDL_VARNA)
    assert not geo.place_matches("lidl", "Варна", {**LIDL_VARNA, "businessStatus": "CLOSED_PERMANENTLY"})


def test_cyrillic_names_and_station_lookalikes():
    tmarket = {**LIDL_VARNA, "displayName": {"text": "Т Маркет Изгрев"}}
    assert geo.place_matches("tmarket", "Варна", tmarket)
    # "Метро" is also an underground station; only a shop counts.
    station = {**LIDL_VARNA, "displayName": {"text": "Метростанция Сердика"}, "types": ["subway_station"]}
    assert not geo.place_matches("metro", None, station)
    # The alias must be a whole word: "Billabong" is not BILLA.
    assert not geo.place_matches("billa", "Варна", {**LIDL_VARNA, "displayName": {"text": "Billabong"}})


def _locator(handler) -> geo.PlacesLocator:
    return geo.PlacesLocator("test-key", max_requests=3, transport=httpx.MockTransport(handler))


def test_locate_sends_a_text_search_and_skips_wrong_places():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["key"] = request.headers["X-Goog-Api-Key"]
        seen["mask"] = request.headers["X-Goog-FieldMask"]
        seen["body"] = json.loads(request.content)
        other = {**LIDL_VARNA, "id": "other", "displayName": {"text": "Kaufland"}}
        return httpx.Response(200, json={"places": [other, LIDL_VARNA]})

    places = _locator(handler)
    hit = places.locate("lidl", "Lidl", "9000 град Варна, бул. Владислав Варненчик №186", "Варна")
    assert hit == ("ChIJlidl-varna-1", 43.2215, 27.8853)
    assert seen["key"] == "test-key" and "places.location" in seen["mask"]
    assert seen["body"]["textQuery"] == "Lidl бул. Владислав Варненчик 186, Варна"
    assert seen["body"]["regionCode"] == "BG"
    assert places.remaining == 2


def test_locate_stops_at_the_request_budget():
    calls = []
    places = _locator(lambda r: calls.append(r) or httpx.Response(200, json={}))
    for _ in range(5):
        assert places.locate("lidl", "Lidl", "ул. X 1", "Варна") is None
    assert len(calls) == 3


def test_refresh():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/gone"):
            return httpx.Response(404, json={})
        if request.url.path.endswith("/closed"):
            return httpx.Response(200, json={"businessStatus": "CLOSED_PERMANENTLY", "location": {"latitude": 1, "longitude": 2}})
        if request.url.path.endswith("/broken"):
            return httpx.Response(500)
        assert request.headers["X-Goog-FieldMask"] == "location,businessStatus"
        return httpx.Response(200, json={"location": {"latitude": 43.2, "longitude": 27.9}})

    places = geo.PlacesLocator("k", max_requests=10, transport=httpx.MockTransport(handler))
    assert places.refresh("ok") == (43.2, 27.9)
    assert places.refresh("gone") is False
    assert places.refresh("closed") is False
    assert places.refresh("broken") is None


# --- database: point bookkeeping for Google's 30-day cache limit ----------------------------------------------
DSN = os.getenv("TEST_DATABASE_URL")


@pytest.fixture
def db():
    if not DSN:
        pytest.skip("TEST_DATABASE_URL is not set")
    from koshiyam_scrapers.db import Database

    database = Database(DSN)
    database.tracks_locations = True
    with database.conn.cursor() as cur:
        cur.execute("insert into public.chains (code, name) values ('zz_test', 'ZZ') on conflict do nothing")
        cur.execute(
            "insert into public.stores (chain_code, external_id, name, city) values"
            " ('zz_test', 'a', 'A', 'Варна'), ('zz_test', 'b', 'B', 'Варна') returning id::text"
        )
        database.ids = [r[0] for r in cur.fetchall()]
    # Keep the test rows inside one transaction: commits become no-ops and everything rolls back.
    database.conn.commit = lambda: None
    yield database
    database.conn.rollback()
    database.close()


def _row(db, store_id):
    with db.conn.cursor() as cur:
        cur.execute("select lat, lng, location_source, google_place_id from public.stores where id = %s", (store_id,))
        return cur.fetchone()


def test_google_point_is_tracked_and_a_place_belongs_to_one_store(db):
    a, b = db.ids
    assert db.set_store_location(a, 43.1, 27.9, source="google", place_id="P1")
    assert _row(db, a) == (43.1, 27.9, "google", "P1")
    assert not db.set_store_location(b, 43.2, 27.8, source="google", place_id="P1")
    assert _row(db, b) == (None, None, None, None)


def test_expired_google_points_are_cleared_but_the_place_kept(db):
    a, b = db.ids
    db.set_store_location(a, 43.1, 27.9, source="google", place_id="P1")
    db.set_store_location(b, 43.2, 27.8)  # OpenStreetMap: no cache limit
    with db.conn.cursor() as cur:
        cur.execute("update public.stores set located_at = now() - interval '31 days' where id = any(%s::uuid[])", (db.ids,))
    assert db.google_points_due(10, geo.PLACES_REFRESH_DAYS) == [(a, "P1")]
    assert db.clear_expired_google_points(geo.PLACES_MAX_CACHE_DAYS) == 1
    assert _row(db, a) == (None, None, None, "P1")
    assert _row(db, b) == (43.2, 27.8, "nominatim", None)
    # A place with no point is due for a cheap refresh rather than a new search.
    assert db.google_points_due(10, geo.PLACES_REFRESH_DAYS) == [(a, "P1")]
    db.forget_google_place(a)
    assert _row(db, a) == (None, None, None, None)


def test_nightly_run_prefers_google_then_falls_back(db, monkeypatch):
    from koshiyam_scrapers import run

    a, b = db.ids

    class FakePlaces:
        def __init__(self, key, max_requests):
            assert key == "k"
            self.remaining = max_requests

        def refresh(self, place_id):
            raise AssertionError("nothing is due")

        def locate(self, chain, chain_name, address, city):
            return ("PA", 43.1, 27.9) if chain == "zz_test" and address == "ул. А 1" else None

        def close(self):
            pass

    class FakeGeocoder:
        def __init__(self, max_requests):
            pass

        def locate(self, chain_name, address, city, chain_stores_in_city):
            return (43.3, 27.7)

        def close(self):
            pass

    with db.conn.cursor() as cur:
        cur.execute("update public.stores set address = case when id = %s::uuid then 'ул. А 1' else 'ул. Б 2' end"
                    " where id = any(%s::uuid[])", (a, db.ids))
    monkeypatch.setattr(run.geo, "PlacesLocator", FakePlaces)
    monkeypatch.setattr(run.geo, "Geocoder", FakeGeocoder)
    monkeypatch.setenv("GOOGLE_MAPS_API_KEY", "k")
    monkeypatch.setenv("OSM_STORES", "0")
    # This test covers Google -> address fallback. Independent town/brochure jobs have their own
    # tests and close read transactions; running them here would roll back this test's fixture.
    monkeypatch.setattr(run, "place_town_centres", lambda *_: None)
    monkeypatch.setattr(run, "place_from_broshura", lambda *_: None)
    monkeypatch.setattr(db, "stores_missing_location",
                        lambda limit, focus_ekatte: [(a, "ZZ", "ул. А 1", "Варна", "zz_test", 2),
                                                     (b, "ZZ", "ул. Б 2", "Варна", "zz_test", 2)])
    run.locate_stores(db)
    assert _row(db, a) == (43.1, 27.9, "google", "PA")
    assert _row(db, b) == (43.3, 27.7, "nominatim", None)
