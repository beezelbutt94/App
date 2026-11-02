/** Rolling 24-hour limit. Confirmed app administrators are exempt; other users remain rate-limited. */
export const DAILY_GENERATION_LIMIT = 10;

export function generationQuotaExceeded(attemptsLast24h: number, isAppAdmin: boolean): boolean {
  return !isAppAdmin && attemptsLast24h >= DAILY_GENERATION_LIMIT;
}
