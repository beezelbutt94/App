/** Generates a password locally using the browser's cryptographic RNG. Never send or log it. */
const groups = [
  "ABCDEFGHJKLMNPQRSTUVWXYZ",
  "abcdefghijkmnopqrstuvwxyz",
  "23456789",
  "!@#$%&*?-_",
] as const;

function unbiasedIndex(upperBound: number): number {
  if (!Number.isSafeInteger(upperBound) || upperBound < 1) throw new RangeError("Invalid range");
  const limit = Math.floor(0x100000000 / upperBound) * upperBound;
  const bucket = new Uint32Array(1);
  let value: number;
  do {
    globalThis.crypto.getRandomValues(bucket);
    value = bucket[0];
  } while (value >= limit);
  return value % upperBound;
}
function pick(alphabet: string) {
  return alphabet[unbiasedIndex(alphabet.length)];
}
export function generateStrongPassword(length = 20): string {
  if (!Number.isSafeInteger(length) || length < 8 || length > 72) throw new RangeError("Password length must be 8–72");
  const alphabet = groups.join("");
  const characters: string[] = groups.map(pick);
  while (characters.length < length) characters.push(pick(alphabet));
  for (let i = characters.length - 1; i > 0; i--) {
    const j = unbiasedIndex(i + 1);
    [characters[i], characters[j]] = [characters[j], characters[i]];
  }
  return characters.join("");
}
