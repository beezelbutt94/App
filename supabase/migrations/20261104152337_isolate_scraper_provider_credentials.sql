-- The dedicated Actions TinyFish key has authenticated successfully. Keep provider credentials in the job environment.
-- Preserve the Vault secret and owner/server consumers; remove only the ingestion role's cross-platform capability.
revoke execute on function public.scraper_secret(text) from koshiyam_scraper;
