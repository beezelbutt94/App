# Web PWA offline data

An authenticated page associates its local copies with one account and one Supabase session. The browser SDK provides this cache identity. The server checks authentication and row access independently. Menu, grocery and pointer records use AES-256-GCM with a non-extractable key and account/record binding. The queue stores item IDs, timestamps and checkbox state. A user or script with access to this browser profile can use the key.

IndexedDB v4 drops pre-v4 device records, including unsent grocery ticks. Those records lack session binding. Before rollout, ask users to reconnect and sync their old clients. Server records are unchanged. Users can download ready menus again online. Grocery updates from old clients without an expected account ID are refused. Reload old tabs to resume sync.

## Privacy checks

- Foreground checks reconcile session changes on pages without menus. Logout, completed password recovery and confirmed account deletion request local cleanup. Sign-out continues if IndexedDB is unavailable. Verify cleanup before sharing a device.
- Logout removes content, the queue and device keys together. A random revision and SHA-256 hashes of ended session identifiers remain to prevent old tabs from restoring those sessions. No access or refresh token is stored in IndexedDB.
- Key creation, encrypted writes and queued changes check the captured session generation in the write transaction. Authentication failures invalidate that generation. Delayed rejections and acknowledgements cannot erase a successor's data.
- The offline document rechecks access after decryption, on lifecycle broadcasts, on focus and after page restoration. A disconnected device cannot discover a server-side revocation until it reconnects. Keep devices locked.

## Offline cards in QA

Set `KOSHIYAM_OFFLINE_WALLET=1` in an isolated Vercel Preview or a local development environment. The production gate refuses offline exports. Existing authenticated online barcodes stay available.

A user can explicitly save or remove all static cards on one device. The server requires the expected account and queries that owner's records. It generates PNG copies without printed card numbers. The client rejects SVG, redirects and invalid PNG signatures. It seals card IDs, retailer names and rasters in one expiring record. A person who can scan the raster can recover its code. Dynamic codes and activated coupons still require the retailer's app.

The offline page renders cards only in its wallet view. Access expires after 24 hours by device clock. Expiry blocks rendering and is not a guarantee of immediate physical erasure. Card IDs are checked when the online wallet opens again. Membership changes discard the saved wallet. Removal advances a revision that blocks outstanding downloads from restoring deleted copies. Application logout clears the key.

## Required acceptance

Run the regression suites with synthetic accounts, in-memory IndexedDB and Web Crypto. Separately verify installed PWA updates, old tabs, a blocked upgrade, offline reload and reconnect, account switching, logout, expired sessions and server-side revocation on real devices. Confirm the browser back button cannot reveal the previous user's snapshot. Verify opt-in, QR and linear scanning, expiry, removal and failed download on isolated Preview before any production wallet decision.
