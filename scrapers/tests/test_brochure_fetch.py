from dataclasses import replace
from datetime import date

from koshiyam_scrapers.brochure_fetch import drafts_from_page, fetch, periods, visible_text
from koshiyam_scrapers.brochure_schedule import SOURCES
from koshiyam_scrapers.http import FetchError

READ_ON = date(2026, 11, 11)
LIDL = next(s for s in SOURCES if s.chain == "lidl")
# The shape of the offers block on Lidl's brochure page on 11 November 2026: label, then a period without a year.
LIDL_PAGE = """<html><head><style>.x{color:red}</style><script>var d="01.01. до 05.01.";</script></head><body>
<h1>Брошура</h1><a>от 26.10. до 22.11.</a><span>Кошница с грижа</span><a>По-малко сол и захар</a>
<a>от 02.11. до 08.11.</a><span>Седмични предложения</span><a>от 09.11. до 15.11.</a><span>Седмични&nbsp;предложения</span>
<a>от 12.10. до 08.11.</a><span>Събирай и пести</span></body></html>"""


class FakeClient:
    def __init__(self, body: str | None) -> None:
        self.body, self.calls = body, []

    def get(self, url: str):
        self.calls.append(url)
        if self.body is None:
            raise FetchError(f"robots.txt disallows {url}")
        return type("R", (), {"text": self.body})()


def test_scripts_styles_and_tags_never_reach_the_text():
    text = visible_text(LIDL_PAGE)
    assert "01.01." not in text and "color" not in text and "<" not in text
    assert "Седмични предложения" in text


def test_periods_without_a_year_take_the_year_of_the_day_they_were_read():
    found = periods(visible_text(LIDL_PAGE), READ_ON)
    assert [(a.isoformat(), b.isoformat()) for a, b, _ in found] == [
        ("2026-10-26", "2026-11-22"), ("2026-11-02", "2026-11-08"), ("2026-11-09", "2026-11-15"),
        ("2026-10-12", "2026-11-08"),
    ]
    assert found[0][2].startswith("Кошница с грижа")


def test_a_period_across_new_year_and_a_full_date_are_both_read():
    assert periods("от 28.12. до 03.01. Празнична брошура", date(2026, 12, 29))[0][:2] == (
        date(2026, 12, 28), date(2027, 1, 3))
    assert periods("от 28.12. до 03.01.", date(2027, 1, 2))[0][:2] == (date(2026, 12, 28), date(2027, 1, 3))
    assert periods("Валидна 05.11.2026 г. - 18.11.2026 г.", READ_ON)[0][:2] == (date(2026, 11, 5), date(2026, 11, 18))


def test_impossible_far_or_overlong_periods_are_not_brochures():
    assert periods("от 31.02. до 05.03.", READ_ON) == []
    assert periods("от 01.03. до 07.03.", READ_ON) == []  # four months away from the day it was read
    assert periods("от 01.09. до 30.11.", READ_ON) == []  # ninety days is a campaign, not a brochure
    assert periods("Цена 2.49 лв. до 3.99 лв.", READ_ON) == []


def test_drafts_skip_periods_that_are_over_and_point_back_to_the_chain():
    drafts = drafts_from_page(LIDL, LIDL_PAGE, READ_ON)
    assert [(d.valid_from.isoformat(), d.valid_to.isoformat()) for d in drafts] == [
        ("2026-10-26", "2026-11-22"), ("2026-11-09", "2026-11-15")]
    assert all(d.source_url == LIDL.entry_url and d.chain == "lidl" and 5 <= len(d.title) <= 180 for d in drafts)


def test_a_disabled_source_is_never_requested():
    client = FakeClient(LIDL_PAGE)
    assert fetch(LIDL, READ_ON, client).status == "disabled"
    assert client.calls == []


def test_enabled_source_reports_drafts_no_period_or_a_block():
    on = replace(LIDL, enabled=True)
    assert fetch(on, READ_ON, FakeClient(LIDL_PAGE)).status == "drafts"
    empty = fetch(on, READ_ON, FakeClient("<html><body>Седмична брошура</body></html>"))
    assert empty.status == "no_period_on_page" and empty.drafts == ()
    blocked = fetch(on, READ_ON, FakeClient(None))
    assert blocked.status == "blocked" and "robots" in blocked.detail
