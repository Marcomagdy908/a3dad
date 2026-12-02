import type { EventItem } from "../types";

const ARABIC_MONTHS = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];

export function getDefaultAcademicStartYear(now = new Date()): number {
  const month = now.getMonth(); // 0 = Jan, 8 = Sept
  return month >= 8 ? now.getFullYear() : now.getFullYear() - 1;
}

export function getYearId(startYear: number): string {
  return `${startYear}-${startYear + 1}`;
}

export function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatLocalTodayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatArabicDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const monthName = ARABIC_MONTHS[m - 1] ?? "";
  return `${d} ${monthName} ${y}`;
}

/**
 * Generates every Friday from September 1 of `startYear` through September 30 of `startYear + 1`.
 */
export function generateAcademicYearFridays(startYear: number): EventItem[] {
  const yearId = getYearId(startYear);
  const start = new Date(Date.UTC(startYear, 8, 1)); // Sept 1
  const end = new Date(Date.UTC(startYear + 1, 8, 30)); // Sept 30 next year

  // Advance to first Friday (UTC day === 5)
  const day = start.getUTCDay();
  const offsetToFriday = (5 - day + 7) % 7;
  const cursor = new Date(start);
  cursor.setUTCDate(cursor.getUTCDate() + offsetToFriday);

  const events: EventItem[] = [];
  const now = Date.now();
  while (cursor <= end) {
    const iso = formatIsoDate(cursor);
    events.push({
      id: iso,
      yearId,
      date: iso,
      title: `جمعة ${formatArabicDate(iso)}`,
      isFriday: true,
      status: "upcoming",
      createdAt: now,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }
  return events;
}

export function pickDefaultEventId(events: EventItem[]): string {
  if (events.length === 0) return "";
  const openEvent = events.find((e) => e.status === "open");
  if (openEvent) return openEvent.id;

  const today = formatLocalTodayIso();
  const active = events.filter((e) => e.status !== "cancelled");
  const pool = active.length > 0 ? active : events;

  const exact = pool.find((e) => e.date === today);
  if (exact) return exact.id;

  const upcoming = pool.find((e) => e.date > today);
  if (upcoming) return upcoming.id;

  return pool[pool.length - 1].id;
}
