# Sources for the brochure scheduler and the tips agent

Researched 11 November 2026. This is a proposal for the owner to approve (follow items F2 and F3 in
`PLAN_CONTENT_AUTOMATION_2026-11-11.md`). Nothing here is switched on: every brochure source stays
`enabled=False` and the tips collector does not exist yet.

**What was checked:** each site's `robots.txt`, and that the brochure page loads.
**What was not checked:** each site's terms of use. `robots.txt` says whether a crawler may read a page; it does
not grant the right to republish what is on it. Terms need a human read before a source is enabled.

## 1. Brochures (official chain pages only)

| Chain | Brochure page | robots.txt | Rhythm seen on the page | Proposed |
| --- | --- | --- | --- | --- |
| Kaufland | https://www.kaufland.bg/broshuri.html | No rule against the page | Weekly; next week's shown from Friday; brochure is per store | Yes |
| Lidl | https://www.lidl.bg/c/broshura/s10020060 | No rule against `/c/` pages | Weekly, plus longer themed leaflets | Yes |
| BILLA | https://www.billa.bg/promocii/sedmichna-broshura | No restrictions at all | Weekly; some items excluded in listed small stores | Yes |
| METRO | https://www.metro.bg/oferti/broshuri | Page allowed; `/MSHOP` and some offer pages disallowed | New promotions every 2 weeks on Thursday, visible from Monday | Yes, brochure page only |
| T Market | https://tmarket.bg/page/broshuri (also `/page/active-brochures/`, `/page/up-coming-brochures/`) | Page allowed; asks for `Crawl-Delay: 3`; its `llms.txt` refused automated reading | Current and upcoming lists | Yes, at most one request per 3 s |
| Fantastico | https://www.fantastico.bg/ | Not checked | Not checked | Hold until checked |

Not proposed: brochure aggregators (broshura.bg and the "Каталози и брошури" apps). They republish the chains'
material; taking it from them adds a second rights holder and a staleness risk for no gain.

Rules the fetcher will follow once a chain is approved:
- one read per chain on the day the schedule says, never a crawl of the whole site;
- honour `robots.txt` and any crawl delay; identify itself with a contact address;
- store dates, a link back to the chain's own brochure, and prices as review drafts; no brochure images or PDFs
  are copied unless the chain's terms allow it;
- prices from a brochure are published only after review, with the validity dates and the store caveats
  (Kaufland is per store, BILLA excludes listed stores, METRO offers do not apply online).

## 2. Tips and techniques

### Group A: open or public sources (recommended to start with)

| Source | Why | Condition |
| --- | --- | --- |
| https://www.foodsafety.gov | US government food-safety guidance (storage times, safe temperatures) | robots allows content pages; US federal works are generally public domain; credit the source |
| https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents | Techniques, ingredients, basics | Wikibooks text is CC BY-SA: credit and share alike, so a tip drawn from it must carry that licence |
| БАБХ (bfsa.bg) | Bulgarian food-safety authority | Could not be reached during research; check before use |

### Group B: chains' own recipe and advice pages (facts only, with a link)

| Source | robots.txt |
| --- | --- |
| Lidl "Рецепти" on lidl.bg | No rule against it |
| Kaufland recipes on kaufland.bg | No rule against it |
| https://tmarket.bg/page/recepti | Allowed, 3 s delay |

Their text and photos are theirs. The agent may take the idea of a technique, write it fresh, and link back.

### Group C: Bulgarian cooking sites (ask permission first)

| Source | robots.txt | Note |
| --- | --- | --- |
| https://www.1001recepti.com | Only banner scripts disallowed | Terms not read |
| https://www.bonapeti.bg | No restrictions | Terms not read |
| https://www.supichka.com | Only `/admin/` disallowed | Terms not read |
| https://www.10te.bg | Not checked | Publishes kitchen-mistake articles |

These are commercial publishers. Recommended route: a short email asking for permission to summarise with a
link; until then, not enabled.

### Excluded

| Source | Reason |
| --- | --- |
| recepti.gotvach.bg | robots.txt disallows AI crawlers by name (`anthropic-ai`, `ClaudeBot`) |
| seriouseats.com | robots.txt disallows AI crawlers by name |
| bbcgoodfood.com | robots.txt carries `ai-train=no` and blocks several AI crawlers; treated as a no |

### How every tip is handled, whatever the source

- Written fresh in Bulgarian; the existing gate (`web/lib/tipDraft.ts`) rejects a draft that shares more than
  7 consecutive words with its source, and every draft lands in status `review`.
- Each tip keeps its source link. Health, allergy and food-safety claims are published only when they come from
  Group A.
- Categories: storage and freshness, knife and prep, cooking techniques, saving money and leftovers, baking,
  food safety.
- Nothing is published without a named reviewer (still open, F3).
