"""Store location helpers: settlement names and OpenStreetMap Nominatim geocoding."""

from __future__ import annotations

import logging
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

_CITY_IN_NAME = re.compile(r"(?:гр\.\s*|^)([А-Я][а-я]+(?:\s[А-Я][а-я]+)?)\s*/")
_GR_CITY = re.compile(r"гр\.\s*([А-Я][а-я]+(?:\s[А-Я][а-я]+)?)")
# Smaller chains name stores after the town in capitals: "КУБРАТ - ул. ...", "БУРЛЕКС ДЕВНЯ - БУЛ. ...", "БАНКЯ".
_UPPER_TOWN = re.compile(r"^(?:БУРЛЕКС\s+)?([А-Я]{3,}(?:\s[А-Я]{2,})?)(?:\s+-\s|\s*$)")


def city_for(ekatte: str | None, store_name: str | None) -> str | None:
    if ekatte and ekatte in EKATTE_CITIES:
        return EKATTE_CITIES[ekatte]
    if store_name:
        for pattern in (_CITY_IN_NAME, _GR_CITY):
            m = pattern.search(store_name)
            if m:
                return m.group(1)
        m = _UPPER_TOWN.match(store_name.strip())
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


class Geocoder:
    """Nominatim client that respects the 1 request/second usage policy."""

    URL = "https://nominatim.openstreetmap.org/search"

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
