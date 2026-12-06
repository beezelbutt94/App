# Runs the price ingestion as a Railway cron job. The Playwright image ships Chromium for
# the rare case where an offers page needs JavaScript rendering. The noble image has Python 3.12
# (pyproject.toml needs >= 3.11); Playwright is pinned to the image's browser build.
FROM mcr.microsoft.com/playwright/python:v1.48.0-noble

WORKDIR /app
COPY pyproject.toml ./
COPY koshiyam_scrapers ./koshiyam_scrapers
RUN pip install --no-cache-dir --break-system-packages '.[browser]' 'playwright==1.48.0'

ENV PYTHONUNBUFFERED=1
# The same sources as the GitHub Actions runner's default ("legacy"). Set SCRAPER_SOURCES=tinyfish in Railway
# only after the TinyFish keys are provisioned (docs/SETUP.md step 6).
ENV SCRAPER_SOURCES=kzp,kaufland,billa
CMD ["python", "-m", "koshiyam_scrapers.run"]
