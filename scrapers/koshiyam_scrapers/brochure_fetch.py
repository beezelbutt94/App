"""Read a chain's own brochure page and propose dated brochure drafts for review.

Only the page named in ``brochure_schedule.SOURCES`` is read, once, through ``PoliteClient`` (robots.txt, rate
limit, honest user agent). Nothing is published from here: a ``Draft`` is a proposal a reviewer confirms in admin
before it reaches ``media_library``. A page that shows no validity period yields no draft and is reported as
``no_period_on_page``; that is the normal answer today for chains whose brochure is drawn by a separate viewer.

Validity periods are read as written on the page ("от 02.11. до 08.11.", "02.11.2026 - 08.11.2026"). When the
year is left out it is taken from the day the page was read, moving a period into the neighbouring year only
when that is the one reading that keeps it within two months of that day.
"""

from __future__ import annotations

import html
import re
from dataclasses import dataclass
from datetime import date, timedelta

from .brochure_schedule import BrochureSource
from .http import FetchError, PoliteClient

MAX_PERIOD_DAYS = 45  # themed leaflets run about four weeks; anything longer is not a brochure period
MAX_DISTANCE_DAYS = 62

_TAG = re.compile(r"<(script|style)\b.*?</\1>|<[^>]+>", re.DOTALL | re.IGNORECASE)
_DAY = r"(\d{1,2})\.(\d{1,2})\.?(?:(\d{4})\s*(?:г\.?)?)?"
_PERIOD = re.compile(rf"(?:от\s+)?{_DAY}\s*(?:до|-|–|—)\s*{_DAY}", re.IGNORECASE)


@dataclass(frozen=True)
class Draft:
    chain: str
    title: str
    source_url: str
    valid_from: date
    valid_to: date


@dataclass(frozen=True)
class FetchReport:
    chain: str
    status: str  # "drafts" | "no_period_on_page" | "disabled" | "blocked"
    drafts: tuple[Draft, ...] = ()
    detail: str = ""


def visible_text(page: str) -> str:
    """The page's text with markup, scripts and styles removed, one space between pieces."""
    return re.sub(r"\s+", " ", html.unescape(_TAG.sub(" ", page))).strip()


def _day(day: str, month: str, year: int) -> date | None:
    try:
        return date(year, int(month), int(day))
    except ValueError:
        return None


def _resolve(match: re.Match[str], read_on: date) -> tuple[date, date] | None:
    d1, m1, y1, d2, m2, y2 = match.groups()
    years = [int(y2 or y1)] if (y1 or y2) else [read_on.year, read_on.year + 1, read_on.year - 1]
    for year in years:
        end = _day(d2, m2, year)
        start = _day(d1, m1, int(y1) if y1 else year)
        if start and end and start > end and not y1:
            start = _day(d1, m1, year - 1)  # a period written across New Year: 28.12. - 03.01.
        if not start or not end or start > end or (end - start).days > MAX_PERIOD_DAYS:
            continue
        if abs((start - read_on).days) <= MAX_DISTANCE_DAYS or abs((end - read_on).days) <= MAX_DISTANCE_DAYS:
            return start, end
    return None


def periods(text: str, read_on: date) -> list[tuple[date, date, str]]:
    """Each distinct validity period in the text, with the words that follow it as a label, in page order."""
    found: list[tuple[date, date, str]] = []
    seen: set[tuple[date, date]] = set()
    for match in _PERIOD.finditer(text):
        resolved = _resolve(match, read_on)
        if not resolved or resolved in seen:
            continue
        seen.add(resolved)
        label = re.split(r"\s(?:от\s+)?\d{1,2}\.\d{1,2}\.", text[match.end():], maxsplit=1)[0].strip(" .,:;-–")
        found.append((*resolved, " ".join(label.split()[:6])))
    return found


def drafts_from_page(source: BrochureSource, page: str, read_on: date) -> list[Draft]:
    """Drafts for periods that have not ended; a period that is already over is history, not a brochure."""
    out: list[Draft] = []
    for start, end, label in periods(visible_text(page), read_on):
        if end < read_on - timedelta(days=1):
            continue
        title = f"{source.chain.capitalize()}: {label}" if len(label) >= 3 else f"{source.chain.capitalize()}: брошура"
        out.append(Draft(source.chain, title[:180], source.entry_url, start, end))
    return out


def fetch(source: BrochureSource, read_on: date, client: PoliteClient) -> FetchReport:
    if not source.enabled:
        return FetchReport(source.chain, "disabled")
    try:
        page = client.get(source.entry_url).text
    except FetchError as exc:
        return FetchReport(source.chain, "blocked", detail=str(exc))
    drafts = tuple(drafts_from_page(source, page, read_on))
    return FetchReport(source.chain, "drafts" if drafts else "no_period_on_page", drafts)
