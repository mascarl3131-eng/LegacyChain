# LegacyChain Connect — release candidate

## Scope
Two separate features: geographic ancestry estimates (local encrypted device-draft workflow) and connections based on *reported* laboratory matches. Genetic ancestry percentages are never used to infer kinship. No ingestion of raw genotype files, no provider account access or automatic matching. The CSV/JSON match format is LegacyChain's explicit interchange template, not a claim of vendor-specific compatibility. It accepts provider, shared cM, optional segment count, and a reported relationship. Do not include names or contact details.

## Private network
- Verified accounts can voluntarily connect using a 256-bit one-use code. Server stores only its SHA-256 hash, and it expires after seven days. The recipient provides their own chosen family label; the issuer must independently verify the recipient and confirm before evidence is shared.
- The connection is mutual consent, not independently verified genetic proof. A shared ancestor is a hypothesis entered by a participant. Family trees, memberships, capsules and private media are never automatically merged or disclosed.
- Each bridge is a private pairwise space for hypotheses, memories and up to 20 captioned photos. Images are resized and JPEG re-encoded in the browser to remove metadata, are limited to 256 KiB, are retrieved only on demand from the authenticated API, and are not included in bridge lists. No public bucket or permanent public file URL. Recipients can retain copies; no end-to-end encryption claim.
- Each participant can remove the bridge (including shared notes/photos) or block the other. Ownership and access are checked inside the transactional service-only database function. Direct browser roles have no grants and all three tables use RLS. The client refreshes on focus and at 30-second intervals while visible; previously displayed information is not remotely erased from a recipient's memory or external copies.
- The consent statement is an adult self-declaration, not age verification. Genetic information is sensitive; production privacy/retention disclosures and statutory rights need review, including unexpected findings, account deletion and backup retention.

## Verification and launch gate
Run `npm run test:connect` (import tests + disposable PGlite SQL + real handler/browser flow with three fictitious accounts and an original synthetic photo), `npm run test:schema`, `npm run check:api`, `npm run check:i18n`, and `npm run build`. No production service or user data is needed for these tests.

The migration is a candidate only. Before launch, apply it to an **isolated staging Supabase project**, run database advisors and verify Data API grants with the real authenticated API. Schedule `select public.connect_purge_expired();` hourly with the database's private scheduler and confirm expiry deletion. Confirm production backup, legal/policy review, data deletion/export handling, abuse controls and rate limits, account verification, and user approval; only then consider production. No genetic-matching engine or vendor integration is included.
