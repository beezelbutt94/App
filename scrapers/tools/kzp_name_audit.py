"""Count labels per Kaufland code in one public KZP snapshot. Never opens a database."""

import argparse
import json
import re
import sys
from collections import Counter
from datetime import date

from koshiyam_scrapers.http import PoliteClient
from koshiyam_scrapers.sources import kzp


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("day", type=date.fromisoformat)
    args = parser.parse_args()
    products: Counter[tuple[str, str]] = Counter()
    with PoliteClient() as client:
        published, offers = kzp.fetch(client, chains={"kaufland"}, day=args.day, max_lookback_days=0)
        for i, offer in enumerate(offers, 1):
            if i > 500_000 or len(offer.name) > 512:
                sys.exit("KZP catalogue exceeds review bounds")
            if re.fullmatch("[0-9]{1,24}", offer.product_code):
                products[(offer.product_code, offer.name)] += 1

    if not products or len(products) > 5000:
        sys.exit("No numeric codes or too many labels to review")
    print(f"{published} · {len(products)} public code/label pairs · {sum(products.values())} observations")
    for (code, name), n in sorted(products.items()):
        # JSON escapes control characters. Also escape CI command delimiters in retailer text.
        line = json.dumps([code, name, n], ensure_ascii=False)
        print("KZP", line.replace(":", "\\u003a").replace("#", "\\u0023"))


if __name__ == "__main__":
    main()
