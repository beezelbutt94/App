import httpx
import pytest

from koshiyam_scrapers import osm


def test_parse_address_formats():
    assert osm.parse_address("гр. Пловдив, р-н Централен, ул. Загоре №15") == ("загоре", "15")
    assert osm.parse_address("ул. ген.Никола Жеков12") == ("никола жеков", "12")
    assert osm.parse_address("1063 град София, район Средец, ул. Ген. Йосиф В. Гурко № 10") == ("йосиф в гурко", "10")
    assert osm.parse_address("БУЛ. ДЖАВАХАРВАЛ НЕРУ 26") == ("джавахарвал неру", "26")
    assert osm.parse_address("гр. София, жк. Дружба 1, до бл.№ 185") == (None, None)
    assert osm.parse_address(None) == (None, None)


def test_street_names_compare_without_titles():
    assert osm.streets_match(osm.street_key("бул. Царица Йоанна"), osm.street_key("Царица Йоанна"))
    assert osm.streets_match("йосиф в гурко", osm.street_key("ул. Гурко"))
    assert osm.streets_match(osm.street_key("Хан Кубрат"), "кубрат")
    assert not osm.streets_match("загоре", "загорка")
    assert not osm.streets_match("в", "йосиф в гурко")  # a lone initial is not a street


def test_chain_from_brand_id_or_whole_word_name():
    assert osm.chain_of({"shop": "supermarket", "brand:wikidata": "Q124736748", "name": "CBA Kome"}) == "kome"
    assert osm.chain_of({"shop": "supermarket", "name": "Лидл"}) == "lidl"
    assert osm.chain_of({"shop": "convenience", "name": "Т-Маркет"}) == "tmarket"
    assert osm.chain_of({"shop": "pawnbroker", "name": "Еврокомерс"}) is None
    assert osm.chain_of({"shop": "supermarket", "name": "Пепи Комерс"}) is None  # not "Коме"
    assert osm.chain_of({"shop": "supermarket", "name": "CBA Kome"}) is None  # two chains, no brand id


def shop(osm_id, chain, lat, lng, city="Варна", street=None, number=None, tagged=True):
    return osm.Shop(osm_id, chain, city, street, number, lat, lng, tagged)


def store(id_, chain, address, lat=None, lng=None, city="Варна"):
    return osm.StoreRef(id_, chain, city, address, lat, lng)


PLACED = store("placed", "lidl", "ул. Девня 1", 43.2000, 27.9000)


def test_street_and_number_match_is_unique_both_ways():
    stores = [PLACED, store("a", "lidl", "бул. Владислав Варненчик 186"), store("b", "lidl", "ул. Девня 5")]
    shops = [
        shop("n/1", "lidl", 43.2001, 27.9001, street="девня", number="1"),  # the placed store's shop: claimed
        shop("n/2", "lidl", 43.2200, 27.8800, street="владислав варненчик", number="186"),
        shop("n/3", "lidl", 43.2300, 27.8700, street="девня", number="5"),
        shop("n/4", "lidl", 43.2310, 27.8710, street="девня", number="5"),  # twin: "b" is ambiguous
    ]
    assert [(s, sh.osm_id, rule) for s, sh, rule in osm.match(stores, shops)] == [("a", "n/2", "street")]


def test_street_far_from_the_city_does_not_match():
    stores = [PLACED, store("a", "lidl", "ул. Девня 5")]
    shops = [shop("n/9", "lidl", 42.70, 23.32, city="София", street="девня", number="5")]
    assert osm.match(stores, shops) == []


def test_street_only_needs_a_tagged_street_in_the_same_city():
    stores = [PLACED, store("a", "tmarket", "ул. Цар Симеон 11"), store("b", "tmarket", "ул. Ропотамо 3")]
    shops = [
        shop("n/5", "tmarket", 43.21, 27.91, street="цар симеон"),
        shop("n/6", "tmarket", 43.22, 27.92, street="ропотамо", tagged=False),  # looked up: number required
        shop("n/11", "tmarket", 43.23, 27.93),  # one more than we list, so "last-one" stays out of it
    ]
    assert [(s, sh.osm_id, r) for s, sh, r in osm.match(stores, shops)] == [("a", "n/5", "street-only")]


def test_last_one_only_when_the_counts_agree():
    stores = [store("p1", "cba", "x", 43.20, 27.90), store("a", "cba", "ОБЕЛЯ")]
    shops = [shop("n/7", "cba", 43.2001, 27.9001), shop("n/8", "cba", 43.25, 27.95)]
    assert [(s, sh.osm_id, r) for s, sh, r in osm.match(stores, shops)] == [("a", "n/8", "last-one")]
    # OpenStreetMap has a shop KZP does not list: the free one may not be ours.
    extra = shops + [shop("n/10", "cba", 43.26, 27.96)]
    assert osm.match(stores, extra) == []


def test_shop_city_falls_back_to_the_nearest_of_our_cities():
    stores = [store("p1", "cba", "x", 43.20, 27.90), store("a", "cba", "ОБЕЛЯ")]
    shops = [shop("n/7", "cba", 43.2001, 27.9001, city=None), shop("n/8", "cba", 43.22, 27.92, city=None)]
    assert [s for s, _, _ in osm.match(stores, shops)] == ["a"]
    far = [shop("n/7", "cba", 43.2001, 27.9001, city=None), shop("n/8", "cba", 43.60, 27.30, city=None)]
    assert osm.match(stores, far) == []


def test_add_streets_looks_up_only_useful_shops():
    stores = [PLACED, store("a", "lidl", "ул. Девня 5")]
    shops = [
        shop("n/1", "lidl", 43.2001, 27.9001),  # claimed by the placed store
        shop("n/2", "lidl", 43.23, 27.87),
        shop("n/3", "kaufland", 43.24, 27.86),  # no Kaufland store is waiting
        shop("n/4", "lidl", 43.25, 27.85, street="девня", number="9"),  # already tagged
    ]
    calls = []

    def reverse(lat, lng):
        calls.append((lat, lng))
        return "улица Девня", "5А"

    out = osm.add_streets(stores, shops, reverse, limit=10)
    assert calls == [(43.23, 27.87)]
    assert (out[1].street, out[1].number, out[1].street_tagged) == ("девня", "5", False)
    assert [(s, sh.osm_id, r) for s, sh, r in osm.match(stores, out)] == [("a", "n/2", "street")]


def test_fetch_falls_back_to_a_mirror():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.host)
        if request.url.host == "overpass-api.de":
            return httpx.Response(504)
        assert b"Q108169047" in request.content
        return httpx.Response(200, json={"elements": [
            {"type": "node", "id": 1, "lat": 43.2, "lon": 27.9,
             "tags": {"shop": "supermarket", "brand:wikidata": "Q108169047", "addr:street": "ул. Девня",
                      "addr:housenumber": "5", "addr:city": "Варна"}},
            {"type": "way", "id": 2, "center": {"lat": 43.3, "lon": 27.8}, "tags": {"shop": "pawnbroker", "name": "Комерс"}},
        ]})

    shops = osm.fetch_shops(transport=httpx.MockTransport(handler))
    assert seen == ["overpass-api.de", "maps.mail.ru"]
    assert shops == [osm.Shop("node/1", "lidl", "Варна", "девня", "5", 43.2, 27.9)]


def test_fetch_gives_up_when_every_instance_fails():
    with pytest.raises(RuntimeError):
        osm.fetch_shops(transport=httpx.MockTransport(lambda r: httpx.Response(503)))


def test_town_centre_prefers_the_namesake_near_the_chain():
    import httpx

    from koshiyam_scrapers.geo import Geocoder

    hits = [
        {"lat": "42.0", "lon": "25.6", "addresstype": "village", "name": "Николово"},  # near Хасково
        {"lat": "43.8", "lon": "26.0", "addresstype": "village", "name": "Николово"},  # near Русе
        {"lat": "43.8", "lon": "26.0", "addresstype": "county", "name": "Николово"},  # not a settlement
    ]
    geocoder = Geocoder(max_requests=5)
    geocoder._client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, json=hits)))
    geocoder._last = 0.0
    assert geocoder.city_centroid("Николово", near=(43.85, 25.95)) == (43.8, 26.0)
    assert geocoder.city_centroid("Николово") == (42.0, 25.6)


def test_town_centre_prefers_towns_and_skips_far_villages():
    import httpx

    from koshiyam_scrapers.geo import Geocoder

    def geocoder(hits):
        g = Geocoder(max_requests=5)
        g._client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, json=hits)))
        return g

    bankya = [{"lat": "42.86", "lon": "22.68", "addresstype": "village"}, {"lat": "42.71", "lon": "23.15", "addresstype": "town"}]
    assert geocoder(bankya).city_centroid("Банкя", near=(42.92, 22.94)) == (42.71, 23.15)
    far_village = [{"lat": "43.06", "lon": "25.62", "addresstype": "village"}]
    assert geocoder(far_village).city_centroid("Лака", near=(43.83, 26.30)) is None
    assert geocoder(far_village).city_centroid("Лака") == (43.06, 25.62)
