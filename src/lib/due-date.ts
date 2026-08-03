/** `YYYY-MM-DD` in local time — what `<input type="date">` expects. */
export function toDateInputValue(date: Date | null): string {
  if (!date) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export type DueTone = "overdue" | "today" | "upcoming";

/**
 * Compared date-to-date in local time, so "today" reads as today rather than
 * flipping at UTC midnight.
 *
 * This depends on *when* and *where* it runs, so callers must not render it
 * during SSR — see `CardFace`, which computes the tone after mount.
 */
export function dueTone(date: Date): DueTone {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const due = new Date(date.getFullYear(), date.getMonth(), date.getDate());

  if (due.getTime() < today.getTime()) return "overdue";
  if (due.getTime() === today.getTime()) return "today";
  return "upcoming";
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/**
 * Deliberately not `toLocaleDateString`. The server's locale and the browser's
 * differ ("03 Aug" vs "3 Aug"), and the mismatch fails hydration on every card
 * that has a due date.
 */
export function formatDueDate(date: Date): string {
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}
