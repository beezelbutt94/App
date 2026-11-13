# KoShiYam legal operator identity — evidence record (2026-11-05)

## Confirmed company identity

The founder provided the company-record link `https://papagal.bg/eik/208456762/5b80`.

Cross-checks:
- https://registri.bg/bg/companies/208456762/ — active Bulgarian company `ПЕШЕЦ` / `ЕООД`, UIC 208456762, registered 2025-08-27, based in Varna; data attributed to the Bulgarian Commercial Register.
- https://companybook.bg/companies/208456762 — `ПЕШЕЦ ЕООД`, UIC 208456762, Varna; source attributes records to the Registry Agency's daily publications.
- https://web.company.guru/208456762 — active `ПЕШЕЦ`, UIC 208456762; registered office: Bulgaria, Varna, Vladislav Varnenchik district, Vladislav Varnenchik residential area, block 11, entrance 12, floor 9, apartment 36, 9000 Varna; formation date 2025-08-27. The site labels VAT status as `Не` (not registered); this is a third-party indicator, not an official tax clearance.
- Papagal search index lists transliteration `PESHETS LTD` for UIC 208456762; direct Papagal content extraction was blocked by anti-bot protection. Official registry live content could not be independently retrieved from the accessible portal, although search index returned the UIC.
- Official authoritative registry for final legal verification: https://portal.registryagency.bg/CR/en/Reports/ActiveConditionTabResult?uic=208456762

## Files updated in PR #148

- BG/EN Terms, Privacy, EULA and Refund: legal entity disclosed as `ПЕШЕЦ ЕООД (PESHETS LTD)` and UIC 208456762 wherever required.
- BG/EN Terms, Privacy and Refund: registered office populated from matching public business records.
- Footer: operator name and UIC now clearly visible.
- Removed marketing/legal assertion that a subscription price includes VAT in the Terms pricing table until official VAT status is verified. **Do not assert non-registration to tax authorities without verification.**
- Automated tests: identity and registered office in legal pages; unresolved contact and effective-date placeholders remain detectable; a visible legal-draft warning appears whenever placeholders remain.

## Still unresolved — not ready for production legal sign-off

1. Verify official UIC, current office and any later amendments in the official Registry Agency record.
2. Confirm whether `support@koshiyam.app` is a monitored mailbox. It occurs in the Android source but **has not been confirmed as deliverable**.
3. Confirm the privacy contact address; confirm whether a Data Protection Officer is designated (do not invent one).
4. Confirm the legal effective date and actually launched product date (company incorporation date is NOT interchangeable with them).
5. Confirm VAT status via official documentation / tax adviser and verify subscription pricing/invoicing language.
6. Confirm whether a public business telephone is maintained; do not invent a telephone number.
7. Have qualified Bulgarian/EU consumer and data-protection counsel approve the final versions.

**Policy:** The source URLs are evidence of company identity, not permission to alter production service, billing, or customer data. This document is for internal review, not a replacement for official registration documents.
