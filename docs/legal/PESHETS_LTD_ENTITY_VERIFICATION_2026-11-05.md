# KoShiYam legal operator: Peshets LTD — verification log (2026-11-05)

## Confirmed source of truth
The product owner identified the legal operator's **name** as **Peshets LTD**. This is the only company identity field confirmed for use in KoShiYam's Terms, Privacy Policy, EULA and Refund Policy. The name already appears in the public draft pages.

## Public searches performed
- Bulgarian Registry Agency official commercial register: https://portal.registryagency.bg/CR/en/reports (entity-name search may need the registered Cyrillic name or an EIK number, plus interactive controls).
- Bulgarian public business directory searches for the exact Latin name `Peshets LTD` and likely Cyrillic transliterations did not yield a reliably identifiable match.
- Similar names such as `ПЕЩ.БГ` (PESHT.BG) and `ПЕШЕКС` (PESHEKS) belong to separately identified businesses. Their registered addresses, UICs and VAT details **must not** be used as Peshets LTD data.

**Status: NOT VERIFIED** for a registry-specific legal entity ID. Lack of a search result does not establish non-registration; exact legal spelling, jurisdiction and registry identifier may differ.

## Required source-backed legal fields before a real public launch
- Exact legal registration jurisdiction, form and registered name in that register.
- EIK/UIC or corresponding official incorporation/company ID.
- Current registered office/official service address.
- VAT registration number only if a valid registration exists; otherwise state the correct inapplicable status after verification.
- Verified support and privacy contacts that receive messages.
- Publication/effective date for each document and review of consumer cancellation and GDPR clauses.

The Android source contains the *candidate* address `support@koshiyam.app`. It is **not evidence that the mailbox exists or receives mail**, so the value is not silently inserted into legal documents.

## Verified public regulator
The Bulgarian Commission for Personal Data Protection (КЗЛД) maintains https://cpdp.bg/ and https://cpdp.bg/en/. The European Data Protection Board lists https://www.cpdp.bg/ as the official site: https://www.edpb.europa.eu/about-edpb/our-members_en. Both BG/EN privacy policies now use explicit HTTPS links to the authority.

## Production acceptance rule
No legal disclosure placeholder may be presented as a verified company fact. `renderLegal()` reports unresolved placeholders and shows an explicit draft warning, rather than displaying a template as a finalized document.

Do not mark `delivery_and_legal` passed until the official identity/contacts are cross-checked and the documents have received legal review. Unverified fields should remain a documented blocker rather than be populated with another company's registration data.
