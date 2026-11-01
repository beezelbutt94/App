from koshiyam_scrapers.broshura import chain_of_slug, parse_store, store_urls
from koshiyam_scrapers.osm import StoreRef, match

PAGE = """<html><script type="application/ld+json">{"@type": "SoftwareApplication", "name": "Broshura.bg"}</script>
<script type="application/ld+json">{"@context": "https://schema.org", "@type": "Store", "name": "BILLA, Ул. Димитър Икономов 36",
 "address": {"@type": "PostalAddress", "streetAddress": "Ул. Димитър Икономов 36", "addressLocality": "Варна", "postalCode": "9010"},
 "geo": {"@type": "GeoCoordinates", "latitude": 43.22048, "longitude": 27.93608}}</script></html>"""

SITEMAP = """<urlset>
<url><loc>https://www.broshura.bg/f/1552545-billa-ul-dimit-r-ikonomov-36-9010-varna</loc></url>
<url><loc>https://www.broshura.bg/f/3312678-benu-kaufland-kv-manastirski-livadi-ul-vasil-stefanov-61-1404-sofia</loc></url>
<url><loc>https://www.broshura.bg/f/1555869-cba-bolero-ul-milin-kam-k-no11-11-8260-carevo</loc></url>
<url><loc>https://www.broshura.bg/f/1600001-t-market-bul-vasil-levski-3-4000-plovdiv</loc></url>
</urlset>"""


def test_chain_slugs():
    assert chain_of_slug("t-market-bul-vasil-levski-3") == "tmarket"
    assert chain_of_slug("fantastiko-ul-x-1") == "fantastico"
    assert chain_of_slug("benu-kaufland-ul-x") is None  # a pharmacy inside a Kaufland, not Kaufland
    assert chain_of_slug("lili-drogerie-ul-x") is None


def test_store_urls_keep_only_wanted_chains():
    urls = store_urls(SITEMAP, {"cba", "tmarket"})
    assert [(page_id, chain) for _, page_id, chain in urls] == [("1555869", "cba"), ("1600001", "tmarket")]


def test_parse_store_reads_schema_org_store():
    shop = parse_store(PAGE, "1552545", "billa")
    assert shop is not None
    assert (shop.osm_id, shop.chain, shop.city, shop.number) == ("broshura:1552545", "billa", "Варна", "36")
    assert shop.street == "димитър икономов"
    assert (shop.lat, shop.lng) == (43.22048, 27.93608)


def test_parse_store_rejects_points_outside_bulgaria_and_pages_without_a_store():
    assert parse_store(PAGE.replace("43.22048", "52.5"), "1", "billa") is None
    assert parse_store("<html></html>", "1", "billa") is None


def test_page_places_the_matching_store():
    shop = parse_store(PAGE, "1552545", "billa")
    stores = [StoreRef("s1", "billa", "Варна", "гр. Варна, ул. Димитър Икономов №36", None, None),
              StoreRef("s2", "billa", "Варна", "гр. Варна, бул. Владислав Варненчик 1", None, None)]
    assert [(store_id, rule) for store_id, _, rule in match(stores, [shop])] == [("s1", "street")]
