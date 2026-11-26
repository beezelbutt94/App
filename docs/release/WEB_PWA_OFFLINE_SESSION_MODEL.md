# Web PWA offline session model

IndexedDB schema v4 binds menu, grocery and pointer records to a foreground account/session lease. Encryption remains AES-256-GCM with non-extractable per-account device keys and record/account additional authenticated data. This protects stored records; it does not protect a device/browser profile that an attacker can already use or scripts running in the app's origin.

An authenticated page prepares account isolation before network requests, including an account with no menu. It obtains the current session identity through the Supabase browser SDK; this is local cache bookkeeping, not an authorization substitute. Server reads and writes retain Auth/RLS checks. A new account or session removes the previous device snapshot and keys.

Each asynchronous write captures one lease. Key creation and final record/outbox writes check its generation in the same transaction as the mutation. Logout deletes content, queued ticks and crypto keys and revokes the lease in one transaction. A delayed encryption, key generation or response cannot use the old lease to recreate content. Stale acknowledgements cannot settle a later generation's tick. The static offline page applies the same transaction guard; lifecycle notifications remove its displayed snapshot when another tab signs out or switches accounts.

Only non-secret SHA-256 session revocation markers remain after cleanup, until browser site data is cleared. No access/refresh token, email, allergy or menu is stored in those markers. They prevent an old mounted tab from reactivating the session it held before logout. A new sign-in has a new session identity. Account deletion and completed password recovery also invoke cleanup. Denied IndexedDB must not prevent server-side sign-out.

The v3 to v4 upgrade discards old device caches that lack lease metadata. No server/customer records are deleted. Ready menus can be saved again online. The worker shell version changes so the lease-aware offline document is fetched on update.

Verification uses in-memory IndexedDB with real Web Crypto, controlled delayed operations, actual component handlers and execution of the shipped offline script with DOM boundary doubles. These checks do not establish persistent browser storage, installed standalone mode, old-tab update delivery, mobile layout or real network reconnect acceptance. Those remain browser release gates.

References: [MDN IndexedDB transaction lifetime](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction), [Supabase session semantics](https://supabase.com/docs/guides/auth/sessions).
