/** Keep browser recovery rules aligned with backend/src/signup.ts and Android PasswordPolicy. */
export function isStrongPassword(password: string): boolean {
  return password.length >= 8 && password.length <= 72 &&
    /\p{Ll}/u.test(password) && /\p{Lu}/u.test(password) && /\p{Nd}/u.test(password) &&
    /[^\p{L}\p{N}\s]/u.test(password);
}
