/** Public profile metadata only; never use these fields for authorization. */
export function registrationProfile(name: string, nickname: string): { full_name: string; nickname: string } | null {
  const full_name = name.trim();
  const alias = nickname.trim();
  if (!full_name || full_name.length > 100 || !alias || alias.length > 40 ||
      /[\p{Cc}\p{Cf}]/u.test(full_name + alias)) return null;
  return { full_name, nickname: alias };
}
