"""Store location helpers: settlement names and OpenStreetMap Nominatim geocoding."""

from __future__ import annotations

import logging
import math
import re
import time

import httpx

from .http import USER_AGENT

log = logging.getLogger(__name__)

# Launch city: its stores are geocoded first (override with FOCUS_EKATTE).
VARNA_EKATTE = "10135"

# EKATTE settlement codes seen in the KZP archive (derived from the Lidl/METRO store lists).
EKATTE_CITIES: dict[str, str] = {
    "00151": "Айтос",
    "00702": "Асеновград",
    "02508": "Балчик",
    "04279": "Благоевград",
    "05815": "Ботевград",
    "07079": "Бургас",
    "10135": "Варна",
    "10447": "Велико Търново",
    "10450": "Велинград",
    "10971": "Видин",
    "12259": "Враца",
    "14218": "Габрово",
    "16359": "Горна Оряховица",
    "17395": "Гоце Делчев",
    "21052": "Димитровград",
    "72624": "Добрич",
    "68789": "Дупница",
    "27303": "Елин Пелин",
    "35064": "Каварна",
    "35167": "Казанлък",
    "36498": "Карлово",
    "36525": "Карнобат",
    "37798": "Козлодуй",
    "38978": "Костинброд",
    "40909": "Кърджали",
    "41112": "Кюстендил",
    "43952": "Ловеч",
    "44063": "Лозен",
    "44238": "Лом",
    "44327": "Луковит",
    "48489": "Монтана",
    "55155": "Пазарджик",
    "55302": "Панагюрище",
    "55871": "Перник",
    "56126": "Петрич",
    "56277": "Пещера",
    "56722": "Плевен",
    "56784": "Пловдив",
    "57491": "Поморие",
    "58503": "Провадия",
    "61056": "Равда",
    "61710": "Разград",
    "61813": "Разлог",
    "62075": "Раковски",
    "63427": "Русе",
    "65231": "Самоков",
    "65334": "Сандански",
    "65927": "Севлиево",
    "66264": "Септември",
    "66425": "Силистра",
    "67338": "Сливен",
    "51500": "Слънчев бряг",
    "67653": "Смолян",
    "67800": "Созопол",
    "68134": "София",
    "68850": "Стара Загора",
    "73198": "Троян",
    "73626": "Търговище",
    "77195": "Хасково",
    "48619": "Царево",
    "83510": "Шумен",
    "87374": "Ямбол",
}

_CITY_IN_NAME = re.compile(r"(?:гр\.\s*|^)([А-Я][а-я]+(?:\s[А-Яа-я][а-я]+)?)\s*/")
# Two-word towns keep their second word, capital or not ("гр. Бобов дол,", "гр. Момин проход,", "гр. Стара Загора"),
# when the name is followed by a comma, a slash or the end; otherwise only the first word is the town.
_GR_CITY_TWO = re.compile(r"гр\.\s*([А-Я][а-я]+[\s-][А-Яа-я][а-я]+)\s*(?=,|/|$)")
_GR_CITY = re.compile(r"гр\.\s*([А-Я][а-я]+(?:\s[А-Я][а-я]+)?)")
# Smaller chains name stores after the town in capitals: "КУБРАТ - ул. ...", "БУРЛЕКС ДЕВНЯ - БУЛ. ...", "БАНКЯ".
# BILLA's KZP store names: "Билла 205 САНДАНСКИ УЛ. МАЛАШЕВСКА 13", "Билла 405 НОВА ЗАГОРА УЛ. ...".
_STREET_WORD = r"(?:УЛ|БУЛ|ПЛ|ПЛОЩАД|Ж\.?К|КВ|ГП)\b"
_CHAIN_NO_TOWN = re.compile(
    rf"^Билла\s+\d+\s+((?!{_STREET_WORD})[А-Я]{{3,}}(?:\s(?!{_STREET_WORD})[А-Я]{{3,}})?)\s+{_STREET_WORD}"
)
_UPPER_TOWN = re.compile(r"^(?:БУРЛЕКС\s+)?([А-Я]{3,}(?:\s[А-Я]{2,})?)(?:\s+-\s|\s*$)")


def city_for(ekatte: str | None, store_name: str | None) -> str | None:
    if ekatte and ekatte in EKATTE_CITIES:
        return EKATTE_CITIES[ekatte]
    if store_name:
        for pattern in (_CITY_IN_NAME, _GR_CITY_TWO, _GR_CITY):
            m = pattern.search(store_name)
            if m:
                return m.group(1)
        m = _CHAIN_NO_TOWN.match(store_name.strip()) or _UPPER_TOWN.match(store_name.strip())
        if m:
            return m.group(1).title()
    return None


_LEADING_NOISE = re.compile(r"^\s*\d{3,5}\s+")  # postal code or store number in front
_SETTLEMENT = re.compile(r"^(?:град|гр\.|с\.|село)\s*[А-Яа-я -]+?(?:,\s*|\s+(?=(?:ул|бул|ж\.к|кв|пл)\.?\s))", re.IGNORECASE)
_DISTRICT = re.compile(r"(?:^|,\s*)район\s+[^,]+,?", re.IGNORECASE)


def clean_address(address: str | None) -> str | None:
    """'1047 град София, район Изгрев, ул. Атанас Далчев №2' -> 'ул. Атанас Далчев 2' (the city is sent separately)."""
    if not address:
        return None
    a = _LEADING_NOISE.sub("", address)
    a = _SETTLEMENT.sub("", a)
    a = _DISTRICT.sub("", a)
    a = a.replace("№", " ").replace("  ", " ")
    a = re.sub(r"\s+,", ",", re.sub(r"\s{2,}", " ", a)).strip(" ,")
    return a or None


MAX_VILLAGE_KM = 60


def _km(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Distance in km, flat-earth approximation (fine within Bulgaria)."""
    dy = (a[0] - b[0]) * 111.2
    dx = (a[1] - b[1]) * 111.2 * math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot(dx, dy)


# OpenStreetMap address types that are a settlement (not a district, region or street).
SETTLEMENT_TYPES = {"city", "town", "village", "hamlet", "suburb", "quarter", "municipality"}


class Geocoder:
    """Nominatim client that respects the 1 request/second usage policy."""

    URL = "https://nominatim.openstreetmap.org/search"
    REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"

    def __init__(self, max_requests: int = 50) -> None:
        self._client = httpx.Client(timeout=30, headers={"User-Agent": USER_AGENT})
        self._remaining = max_requests
        self._last = 0.0

    def close(self) -> None:
        self._client.close()

    def locate(
        self, chain_name: str, address: str | None, city: str | None, chain_stores_in_city: int = 1
    ) -> tuple[float, float] | None:
        """Coordinates from the street address; "<chain>, <city>" only when the chain has one store there,
        otherwise every store of the chain in that city would land on the same point."""
        if self._remaining <= 0 or not (address or city):
            return None
        queries: list[str] = []
        cleaned = clean_address(address)
        if cleaned and city:
            queries.append(f"{cleaned}, {city}, България")
        if address and city and address != cleaned:
            queries.append(f"{address}, {city}, България")
        if city and chain_stores_in_city == 1:
            queries.append(f"{chain_name}, {city}, България")
        for query in queries:
            self._remaining -= 1
            wait = 1.1 - (time.monotonic() - self._last)
            if wait > 0:
                time.sleep(wait)
            self._last = time.monotonic()
            try:
                resp = self._client.get(self.URL, params={"q": query, "format": "json", "limit": 1, "countrycodes": "bg"})
                resp.raise_for_status()
                hits = resp.json()
            except (httpx.HTTPError, ValueError) as exc:
                log.warning("geocoding %r failed: %s", query, exc)
                continue
            if hits:
                return float(hits[0]["lat"]), float(hits[0]["lon"])
            if self._remaining <= 0:
                break
        return None

    def city_centroid(self, city: str, near: tuple[float, float] | None = None) -> tuple[float, float] | None:
        """The centre of a Bulgarian town or village. Several places share a name (Николово near Русе and near
        Хасково), so with `near` (the chain's other stores) the closest one wins, otherwise OpenStreetMap's first."""
        if self._remaining <= 0 or not city.strip():
            return None
        self._remaining -= 1
        wait = 1.1 - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        self._last = time.monotonic()
        try:
            resp = self._client.get(self.URL, params={"q": f"{city}, България", "format": "json", "limit": 5,
                                                      "countrycodes": "bg", "featuretype": "settlement"})
            resp.raise_for_status()
            hits = [h for h in resp.json() if h.get("addresstype") in SETTLEMENT_TYPES]
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("locating town %r failed: %s", city, exc)
            return None
        if not hits:
            return None
        # A town wins over a village of the same name (Банкя near Sofia, not the village near Трън; the town of
        # Стражица, not the village near Добрич): chains name stores after towns far more often.
        towns = [h for h in hits if h.get("addresstype") in ("city", "town")]
        points = [(float(h["lat"]), float(h["lon"])) for h in (towns or hits)]
        if not near:
            return points[0]
        best = min(points, key=lambda p: _km(p, near))
        # Only villages, and the nearest is far from the chain's other stores: probably the wrong namesake.
        if not towns and _km(best, near) > MAX_VILLAGE_KM:
            log.info("town %r: nearest match is %.0f km from the chain's stores; left out", city, _km(best, near))
            return None
        return best

    def reverse(self, lat: float, lng: float) -> tuple[str | None, str | None] | None:
        """(street, house number) at a point, from the same budget; None when out of budget or on error."""
        if self._remaining <= 0:
            return None
        self._remaining -= 1
        wait = 1.1 - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        self._last = time.monotonic()
        try:
            resp = self._client.get(self.REVERSE_URL, params={"lat": lat, "lon": lng, "format": "jsonv2", "zoom": 18,
                                                              "addressdetails": 1, "accept-language": "bg"})
            resp.raise_for_status()
            address = resp.json().get("address") or {}
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("reverse geocoding %.5f,%.5f failed: %s", lat, lng, exc)
            return None
        return address.get("road") or address.get("pedestrian"), address.get("house_number")


# How each chain can appear in a Google place name (Latin and Cyrillic spellings), lower case.
CHAIN_ALIASES: dict[str, tuple[str, ...]] = {
    "lidl": ("lidl", "лидл"),
    "kaufland": ("kaufland", "кауфланд"),
    "billa": ("billa", "била"),
    "metro": ("metro", "метро"),
    "fantastico": ("fantastico", "фантастико"),
    "tmarket": ("t market", "t-market", "tmarket", "т маркет", "т-маркет"),
    "cba": ("cba", "сба"),
    "minimart": ("minimart", "минимарт"),
    "patsoni": ("patsoni", "пацони"),
    "kome": ("kome", "коме"),
}

# Place types of a shop selling groceries ("Метро" is also an underground station).
GROCERY_TYPES = frozenset({
    "supermarket", "grocery_store", "convenience_store", "discount_store", "hypermarket", "wholesaler",
    "warehouse_store", "food_store", "market", "store", "department_store",
})

# Google Maps Platform terms: coordinates may be cached for 30 days; refresh a little before that.
PLACES_REFRESH_DAYS = 25
PLACES_MAX_CACHE_DAYS = 30


def _folded(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower().replace("ё", "е")).strip()


def place_matches(chain: str, city: str | None, place: dict) -> bool:
    """The place is this chain's grocery shop in this city, still open."""
    if place.get("businessStatus") == "CLOSED_PERMANENTLY":
        return False
    name = _folded((place.get("displayName") or {}).get("text", ""))
    if not any(re.search(rf"(?<!\w){re.escape(alias)}(?!\w)", name) for alias in CHAIN_ALIASES.get(chain, (chain,))):
        return False
    if not GROCERY_TYPES.intersection(place.get("types") or ()):
        return False
    if city and _folded(city) not in _folded(place.get("formattedAddress", "")):
        return False
    loc = place.get("location") or {}
    return "latitude" in loc and "longitude" in loc


class PlacesLocator:
    """Google Places API (New): finds a store's place and refreshes cached coordinates.

    Only the official API is used (Google's terms forbid scraping Maps pages). Each lookup is one Text
    Search, each refresh one Place Details call asking for the location alone; both stop at `max_requests`.
    """

    SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"
    DETAILS_URL = "https://places.googleapis.com/v1/places/{place_id}"
    SEARCH_FIELDS = "places.id,places.displayName,places.formattedAddress,places.location,places.types,places.businessStatus"

    def __init__(self, api_key: str, max_requests: int = 300, transport: httpx.BaseTransport | None = None) -> None:
        self._client = httpx.Client(timeout=30, headers={"X-Goog-Api-Key": api_key}, transport=transport)
        self.remaining = max_requests

    def close(self) -> None:
        self._client.close()

    def locate(self, chain: str, chain_name: str, address: str | None, city: str | None) -> tuple[str, float, float] | None:
        """(place_id, lat, lng) of the chain's shop at this address, or None when Google has no confident match."""
        if self.remaining <= 0 or not (address or city):
            return None
        where = ", ".join(p for p in (clean_address(address) or address, city) if p)
        self.remaining -= 1
        try:
            resp = self._client.post(
                self.SEARCH_URL,
                headers={"X-Goog-FieldMask": self.SEARCH_FIELDS},
                json={"textQuery": f"{chain_name} {where}", "languageCode": "bg", "regionCode": "BG", "pageSize": 5},
            )
            resp.raise_for_status()
            places = resp.json().get("places", [])
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("Places search for %s %s failed: %s", chain_name, where, exc)
            return None
        for place in places:
            if place_matches(chain, city, place):
                return place["id"], place["location"]["latitude"], place["location"]["longitude"]
        return None

    def refresh(self, place_id: str) -> tuple[float, float] | None | bool:
        """Current coordinates; False when the place is gone or closed for good; None when the call failed."""
        if self.remaining <= 0:
            return None
        self.remaining -= 1
        try:
            resp = self._client.get(self.DETAILS_URL.format(place_id=place_id),
                                    headers={"X-Goog-FieldMask": "location,businessStatus"})
            if resp.status_code == 404:
                return False
            resp.raise_for_status()
            place = resp.json()
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("Places refresh of %s failed: %s", place_id, exc)
            return None
        loc = place.get("location") or {}
        if place.get("businessStatus") == "CLOSED_PERMANENTLY" or "latitude" not in loc:
            return False
        return loc["latitude"], loc["longitude"]
