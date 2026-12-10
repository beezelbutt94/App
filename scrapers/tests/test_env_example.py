"""The scrapers' environment template names every variable the code reads, once."""
import re
from collections import Counter
from pathlib import Path

from koshiyam_scrapers import http

ROOT = Path(__file__).resolve().parents[1]
# os.getenv("NAME", os.environ.get("NAME", os.environ["NAME"]: the name may sit on the next line.
READ = re.compile(r"""os\.(?:getenv|environ\.get|environ)\s*[(\[]\s*["']([A-Z][A-Z0-9_]*)["']""")


def template_names() -> list[str]:
    template = (ROOT / ".env.example").read_text(encoding="utf-8")
    return re.findall(r"^([A-Z][A-Z0-9_]*)=", template, re.MULTILINE)


def test_every_variable_the_scrapers_read_is_in_the_template():
    read: set[str] = set()
    for folder in ("koshiyam_scrapers", "tools"):
        for path in (ROOT / folder).rglob("*.py"):
            read |= set(READ.findall(path.read_text(encoding="utf-8")))
    assert {"DATABASE_URL", "SCRAPER_SOURCES", "SCRAPER_USER_AGENT"} <= read, "the pattern no longer matches how the code reads its environment"
    assert sorted(read - set(template_names())) == []


def test_the_template_names_each_variable_once():
    assert [name for name, count in Counter(template_names()).items() if count > 1] == []


def test_an_empty_user_agent_setting_keeps_the_default():
    assert http.user_agent(None) == http.DEFAULT_USER_AGENT
    assert http.user_agent("  ") == http.DEFAULT_USER_AGENT
    assert http.user_agent(" ExampleBot/2.0 (+https://example.test) ") == "ExampleBot/2.0 (+https://example.test)"
