-- Recovered from production's migration ledger (version 20261104152337, read on 12 December 2026): production ran
-- the statement below on 4 November; this file had been missing from the repository, so a clean replay differed.
-- The dedicated Actions TinyFish key has authenticated successfully. Keep provider credentials in the job environment.
-- Preserve the Vault secret and owner/server consumers; remove only the ingestion role's cross-platform capability.
revoke execute on function public.scraper_secret(text) from koshiyam_scraper;
