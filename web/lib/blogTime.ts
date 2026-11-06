/** Show actual maintenance hours in Bulgaria, not just the calendar date. */
export function formatMaintenanceDateTime(value: string): string {
  const when = new Date(value);
  if (!Number.isFinite(when.getTime())) return "Непотвърден час";
  return new Intl.DateTimeFormat("bg-BG", {
    timeZone: "Europe/Sofia", year: "numeric", month: "long", day: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(when);
}
