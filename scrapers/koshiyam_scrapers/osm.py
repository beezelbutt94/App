"""Store locations from OpenStreetMap shop data (Overpass API, ODbL).

One Overpass query returns every shop of our chains in Bulgaria; each is matched to one of our stores that has
no coordinates yet, by chain and city, then by street and house number. Unmatched shops never become stores:
a store is only useful with prices, and every store with prices is already in the database.
"""

from __future__ import annotations

import logging
import math
import re
from collections import Counter, defaultdict
from collections.abc import Callable
from dataclasses import dataclass, replace

import httpx

from .geo import CHAIN_ALIASES, clean_address
from .http import USER_AGENT

log = logging.getLogger(__name__)

# The public instance first, then mirrors (the usage policy allows a query like this once a day).
OVERPASS_URLS = (
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)

# brand:wikidata of each chain's shops in Bulgaria; the most reliable tag when present.
CHAIN_WIKIDATA: dict[str, str] = {
    "Q108169047": "lidl",
    "Q685967": "kaufland",
    "Q537781": "billa",
    "Q124377887": "billa",  # BILLA Днес
    "Q13610282": "metro",
    "Q61140834": "fantastico",
    "Q64033983": "tmarket",
    "Q779845": "cba",
    "Q124736768": "cba",  # CBA Klasiko
    "Q124736758": "cba",  # CBA Bolero
    "Q119168386": "minimart",
    "Q124736748": "kome",  # CBA Kome
}

GROCERY_SHOPS = frozenset({"supermarket", "convenience", "wholesale", "general", "department_store", "food"})

QUERY = """[out:json][timeout:170];
area["ISO3166-1"="BG"][admin_level=2]->.bg;
(nwr["shop"]["brand:wikidata"~"^(%s)$"](area.bg);
 nwr["shop"]["name"~"%s",i](area.bg););
out center tags;"""

# A shop this close to a store of the same chain that is already on the map is that store.
CLAIM_RADIUS_KM = 0.15
# A shop without addr:city belongs to the nearest of our cities within this distance.
CITY_RADIUS_KM = 6.0
# Street-and-number matches may sit this far from the city centre (large cities, outskirts).
STREET_RADIUS_KM = 25.0


@dataclass(frozen=True)
class Shop:
    osm_id: str
    chain: str
    city: str | None
    street: str | None
    number: str | None
    lat: float
    lng: float
    street_tagged: bool = True  # False: the street came from a reverse lookup (the nearest road)


@dataclass(frozen=True)
class StoreRef:
    id: str
    chain: str
    city: str | None
    address: str | None
    lat: float | None
    lng: float | None


def km(a_lat: float, a_lng: float, b_lat: float, b_lng: float) -> float:
    p = math.pi / 180
    h = (math.sin((b_lat - a_lat) * p / 2) ** 2
         + math.cos(a_lat * p) * math.cos(b_lat * p) * math.sin((b_lng - a_lng) * p / 2) ** 2)
    return 12742 * math.asin(math.sqrt(h))


def _fold(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower().replace("ё", "е")).strip()


# Street types, honorifics and filler that differ between KZP addresses and OSM tags.
_STREET_NOISE = re.compile(
    r"(?<!\w)(ул|улица|бул|булевард|пл|площад|ж\.?\s?к|кв|квартал|мест|местност|ген|генерал|проф|акад|д-р|"
    r"св|арх|инж|хан)(?!\w)\.?",
)
_ADDRESS = re.compile(
    r"(?<!\w)(?:ул|улица|бул|булевард|пл|площад)(?!\w)\.?\s*[\"„“]?([^,№\d\"“”]+?)[\"“”]?\s*(?:№|No\.?|N)?\s*(\d+)",
    re.IGNORECASE,
)


def street_key(street: str) -> str:
    s = _STREET_NOISE.sub(" ", _fold(street))
    s = re.sub(r"[^\w\s-]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def parse_address(address: str | None) -> tuple[str | None, str | None]:
    """'гр. Пловдив, р-н Централен, ул. Загоре №15' -> ('загоре', '15')."""
    if not address:
        return None, None
    m = _ADDRESS.search(clean_address(address) or address)
    if not m:
        return None, None
    return street_key(m.group(1)) or None, m.group(2)


def _first_number(value: str | None) -> str | None:
    m = re.search(r"\d+", value or "")
    return m.group(0) if m else None


def streets_match(a: str, b: str) -> bool:
    """Same street, allowing a dropped first name or title ('йосиф в гурко' ~ 'гурко')."""
    if a == b:
        return True
    ta, tb = set(a.split()), set(b.split())
    short, long_ = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    return bool(short) and short <= long_ and max(len(t) for t in short) >= 4


def chain_of(tags: dict) -> str | None:
    if tags.get("shop") not in GROCERY_SHOPS:
        return None
    by_id = CHAIN_WIKIDATA.get(tags.get("brand:wikidata", ""))
    if by_id:
        return by_id
    name = _fold(" ".join(filter(None, (tags.get("brand"), tags.get("name")))))
    hits = {chain for chain, aliases in CHAIN_ALIASES.items()
            if any(re.search(rf"(?<!\w){re.escape(alias)}(?!\w)", name) for alias in aliases)}
    return hits.pop() if len(hits) == 1 else None  # "CBA Kome" without a brand id is ambiguous


def parse_shops(elements: list[dict]) -> list[Shop]:
    shops = []
    for el in elements:
        tags = el.get("tags") or {}
        chain = chain_of(tags)
        lat = el.get("lat", (el.get("center") or {}).get("lat"))
        lng = el.get("lon", (el.get("center") or {}).get("lon"))
        if not chain or lat is None or lng is None:
            continue
        street = street_key(tags["addr:street"]) if tags.get("addr:street") else None
        shops.append(Shop(f"{el['type']}/{el['id']}", chain, tags.get("addr:city"), street or None,
                          _first_number(tags.get("addr:housenumber")), float(lat), float(lng)))
    return shops


def fetch_shops(timeout: float = 200.0, transport: httpx.BaseTransport | None = None) -> list[Shop]:
    ids = "|".join(sorted(CHAIN_WIKIDATA))
    names = "|".join(sorted({a for aliases in CHAIN_ALIASES.values() for a in aliases if len(a) > 3}))
    query = QUERY % (ids, names)
    last: Exception | None = None
    with httpx.Client(timeout=timeout, headers={"User-Agent": USER_AGENT}, transport=transport) as client:
        for url in OVERPASS_URLS:
            try:
                resp = client.post(url, data={"data": query})
                resp.raise_for_status()
                shops = parse_shops(resp.json().get("elements", []))
                log.info("OpenStreetMap: %d chain shops from %s", len(shops), url)
                return shops
            except (httpx.HTTPError, ValueError) as exc:
                log.warning("Overpass %s failed: %s", url, exc)
                last = exc
    raise RuntimeError(f"every Overpass instance failed: {last}")


def _city_centres(stores: list[StoreRef]) -> dict[str, tuple[float, float]]:
    points: dict[str, list[tuple[float, float]]] = defaultdict(list)
    for s in stores:
        if s.city and s.lat is not None and s.lng is not None:
            points[_fold(s.city)].append((s.lat, s.lng))
    return {c: (sum(p[0] for p in ps) / len(ps), sum(p[1] for p in ps) / len(ps)) for c, ps in points.items()}


def match(stores: list[StoreRef], shops: list[Shop]) -> list[tuple[str, Shop, str]]:
    """(store id, shop, rule) for stores without coordinates that a shop identifies beyond doubt.

    Rules, in order; each pairing must be unique on both sides:
    1. "street": same chain, same street and house number, within 25 km of the store's city.
    2. "street-only": same street (tagged on the shop, not looked up), no number on one side, shop in the
       store's city.
    3. "last-one": the chain's only store without a point in a city and its only unclaimed shop there, and only
       when OpenStreetMap has exactly as many of the chain's shops in that city as we have stores (otherwise the
       free shop may be a store we already placed a little off, or one KZP does not list).
    """
    centres = _city_centres(stores)
    located = [s for s in stores if s.lat is not None and s.lng is not None]
    claimed = {sh.osm_id for sh in shops for s in located
               if s.chain == sh.chain and km(s.lat, s.lng, sh.lat, sh.lng) <= CLAIM_RADIUS_KM}
    free = [sh for sh in shops if sh.osm_id not in claimed]

    def shop_city(sh: Shop) -> str | None:
        if sh.city:
            return _fold(sh.city)
        best = min(centres.items(), key=lambda kv: km(sh.lat, sh.lng, *kv[1]), default=None)
        return best[0] if best and km(sh.lat, sh.lng, *best[1]) <= CITY_RADIUS_KM else None

    cities = {sh.osm_id: shop_city(sh) for sh in shops}
    todo = [s for s in stores if s.lat is None or s.lng is None]
    parsed = {s.id: parse_address(s.address) for s in todo}
    result: list[tuple[str, Shop, str]] = []
    used: set[str] = set()

    def near_city(s: StoreRef, sh: Shop) -> bool:
        centre = centres.get(_fold(s.city or ""))
        if centre:
            return km(sh.lat, sh.lng, *centre) <= STREET_RADIUS_KM
        return cities[sh.osm_id] == _fold(s.city or "")

    def pair_unique(candidates: dict[str, list[Shop]], rule: str) -> None:
        wanted: dict[str, list[str]] = defaultdict(list)
        for store_id, shs in candidates.items():
            for sh in shs:
                wanted[sh.osm_id].append(store_id)
        for store_id, shs in candidates.items():
            if len(shs) == 1 and len(wanted[shs[0].osm_id]) == 1 and shs[0].osm_id not in used:
                result.append((store_id, shs[0], rule))
                used.add(shs[0].osm_id)

    by_street: dict[str, list[Shop]] = {}
    for s in todo:
        street, number = parsed[s.id]
        if street and number:
            by_street[s.id] = [sh for sh in free if sh.chain == s.chain and sh.street and sh.number == number
                               and streets_match(street, sh.street) and near_city(s, sh)]
    pair_unique(by_street, "street")

    done = {r[0] for r in result}
    loose: dict[str, list[Shop]] = {}
    for s in todo:
        street, number = parsed[s.id]
        if s.id in done or not street:
            continue
        loose[s.id] = [sh for sh in free if sh.osm_id not in used and sh.chain == s.chain and sh.street
                       and sh.street_tagged and (not number or not sh.number) and streets_match(street, sh.street)
                       and cities[sh.osm_id] == _fold(s.city or "")]
    pair_unique(loose, "street-only")

    done = {r[0] for r in result}
    left: dict[tuple[str, str], list[StoreRef]] = defaultdict(list)
    for s in todo:
        if s.id not in done and s.city:
            left[(s.chain, _fold(s.city))].append(s)
    open_shops: dict[tuple[str, str], list[Shop]] = defaultdict(list)
    for sh in free:
        if sh.osm_id not in used and cities[sh.osm_id]:
            open_shops[(sh.chain, cities[sh.osm_id])].append(sh)
    ours = Counter((s.chain, _fold(s.city)) for s in stores if s.city)
    theirs = Counter((sh.chain, cities[sh.osm_id]) for sh in shops if cities[sh.osm_id])
    for key, group in left.items():
        if len(group) == 1 and len(open_shops.get(key, [])) == 1 and ours[key] == theirs[key]:
            result.append((group[0].id, open_shops[key][0], "last-one"))
            used.add(open_shops[key][0].osm_id)
    return result


def add_streets(stores: list[StoreRef], shops: list[Shop],
                reverse: Callable[[float, float], tuple[str | None, str | None] | None], limit: int) -> list[Shop]:
    """Looks up the street and number of untagged shops that could still place a store: a free shop of a chain
    with stores lacking a point. Each lookup is one Nominatim reverse call (1 per second)."""
    located = [s for s in stores if s.lat is not None and s.lng is not None]
    waiting = {s.chain for s in stores if s.lat is None or s.lng is None}
    out: list[Shop] = []
    for sh in shops:
        if (limit > 0 and not sh.street and sh.chain in waiting
                and not any(s.chain == sh.chain and km(s.lat, s.lng, sh.lat, sh.lng) <= CLAIM_RADIUS_KM for s in located)):
            limit -= 1
            found = reverse(sh.lat, sh.lng)
            if found and found[0]:
                sh = replace(sh, street=street_key(found[0]) or None, number=sh.number or _first_number(found[1]),
                             street_tagged=False)
        out.append(sh)
    return out
