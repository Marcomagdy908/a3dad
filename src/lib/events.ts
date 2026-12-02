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

/**
 * Returns local midnight timestamps for a Friday event:
 * opens at 12:00 AM on `isoDate` and closes at 12:00 AM on the following Friday (+7 days).
 */
export function getFridayWindowMs(isoDate: string): {
  opensAt: number;
  closesAt: number;
} {
  const [y, m, d] = isoDate.split("-").map(Number);
  const start = new Date(y, m - 1, d, 0, 0, 0, 0);
  const end = new Date(y, m - 1, d + 7, 0, 0, 0, 0);
  return {
    opensAt: start.getTime(),
    closesAt: end.getTime(),
  };
}

/**
 * Returns the YYYY-MM-DD of the most recent Friday (including today if today is Friday).
 * Transitions automatically at Friday 12:00 AM local time.
 */
export function getCurrentActiveFridayIso(now = new Date()): string {
  const day = now.getDay(); // 0=Sun .. 5=Fri .. 6=Sat
  const daysSinceFriday = (day - 5 + 7) % 7;
  const activeFriday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysSinceFriday,
    0,
    0,
    0,
    0
  );
  return formatLocalTodayIso(activeFriday);
}

export function getNextFridayIso(fridayIso: string): string {
  const [y, m, d] = fridayIso.split("-").map(Number);
  const next = new Date(y, m - 1, d + 7, 0, 0, 0, 0);
  return formatLocalTodayIso(next);
}

export function isEventCurrentlyOpenForOnline(
  event: EventItem,
  nowMs = Date.now()
): boolean {
  if (event.status === "open") return true;
  if (event.status === "cancelled" || event.status === "closed") return false;
  if (!event.isFriday) return false;

  const { opensAt, closesAt } =
    typeof event.opensAt === "number" && typeof event.closesAt === "number"
      ? { opensAt: event.opensAt, closesAt: event.closesAt }
      : getFridayWindowMs(event.date);

  return nowMs >= opensAt && nowMs < closesAt;
}

export function formatArabicDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const monthName = ARABIC_MONTHS[m - 1] ?? "";
  return `${d} ${monthName} ${y}`;
}

/**
 * Generates every Friday from `max(Sept 1 of startYear, today)` through `Sept 30 of startYear + 1`
 * so no past weeks before today are created.
 */
export function generateAcademicYearFridays(
  startYear: number,
  fromDate = new Date()
): EventItem[] {
  const yearId = getYearId(startYear);
  const septStart = new Date(Date.UTC(startYear, 8, 1)); // Sept 1
  const todayUtc = new Date(
    Date.UTC(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate())
  );
  const start = todayUtc > septStart ? todayUtc : septStart;
  const end = new Date(Date.UTC(startYear + 1, 8, 30)); // Sept 30 next year

  // Advance to the next Friday (or today if today is Friday, UTC day === 5)
  const day = start.getUTCDay();
  const offsetToFriday = (5 - day + 7) % 7;
  const cursor = new Date(start);
  cursor.setUTCDate(cursor.getUTCDate() + offsetToFriday);

  const events: EventItem[] = [];
  const now = Date.now();
  while (cursor <= end) {
    const iso = formatIsoDate(cursor);
    const { opensAt, closesAt } = getFridayWindowMs(iso);
    events.push({
      id: iso,
      yearId,
      date: iso,
      title: `جمعة ${formatArabicDate(iso)}`,
      isFriday: true,
      status: "upcoming",
      opensAt,
      closesAt,
      createdAt: now,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }
  return events;
}

export function pickDefaultEventId(events: EventItem[]): string {
  if (events.length === 0) return "";
  const activeNow = events.find((e) => isEventCurrentlyOpenForOnline(e));
  if (activeNow) return activeNow.id;

  const today = formatLocalTodayIso();
  const active = events.filter((e) => e.status !== "cancelled");
  const pool = active.length > 0 ? active : events;

  const exact = pool.find((e) => e.date === today);
  if (exact) return exact.id;

  const upcoming = pool.find((e) => e.date > today);
  if (upcoming) return upcoming.id;

  return pool[pool.length - 1].id;
}
