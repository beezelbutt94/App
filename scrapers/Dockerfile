# Runs the price ingestion as a Railway cron job. The Playwright image ships Chromium for
# the rare case where an offers page needs JavaScript rendering.
FROM mcr.microsoft.com/playwright/python:v1.48.0-jammy

WORKDIR /app
COPY pyproject.toml ./
COPY koshiyam_scrapers ./koshiyam_scrapers
RUN pip install --no-cache-dir '.[browser]'

ENV PYTHONUNBUFFERED=1
CMD ["python", "-m", "koshiyam_scrapers.run"]
