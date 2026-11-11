/**
 * Prevent spreadsheet formula execution when a reviewer opens externally supplied
 * QA evidence as CSV. Excel/LibreOffice may evaluate even quoted cells.
 */
export function escapeCsvCell(value: string): string {
  const needsNeutralization = /^[\s\uFEFF\u200B]*[=+\-@]/u.test(value);
  const safe = (needsNeutralization ? "'" : "") + value;
  return '"' + safe.replace(/"/g, '""') + '"';
}
