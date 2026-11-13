/**
 * Encryption for menus and grocery lists kept on the device for offline use.
 *
 * Each account gets its own AES-256-GCM key, generated in the browser and stored as a NON-EXTRACTABLE CryptoKey:
 * scripts can use it to encrypt and decrypt, but its bytes can never be read or exported. Every record is bound to
 * its store, id and account (additional authenticated data), so a record copied over another one fails to decrypt.
 * Signing out deletes the key together with the data; ciphertext left in a backup or a profile copy is then useless.
 *
 * What this does not do: stop someone who is using this unlocked browser profile, where the app itself can decrypt.
 * That needs the device's screen lock, or an app PIN.
 */
export type Sealed = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };

export const KEY_ALGORITHM = { name: "AES-GCM", length: 256 } as const;

export function generateOfflineKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(KEY_ALGORITHM, false, ["encrypt", "decrypt"]);
}

/** Additional authenticated data: where a record lives and whose it is. The offline page builds the same string. */
export const recordContext = (store: string, id: string, userId: string) => `${store}|${id}|${userId}`;

export async function seal(key: CryptoKey, context: string, value: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(context) },
    key, new TextEncoder().encode(JSON.stringify(value)));
  return { iv, data };
}

/** Throws when the key, the context or a single bit of the record is wrong. */
export async function open(key: CryptoKey, context: string, sealed: Sealed): Promise<unknown> {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.iv, additionalData: new TextEncoder().encode(context) },
    key, sealed.data);
  return JSON.parse(new TextDecoder().decode(plain)) as unknown;
}
