export const CLINIC_TZ = 'Asia/Dhaka';
export const DHAKA_OFFSET = '+06:00';

/** Parse "HH:mm" into minutes since midnight (0..1439). */
export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Format a Prisma @db.Time(0) Date (stored at 1970-01-01 UTC) as "HH:mm". */
export function timeDateToHhmm(d: Date | null): string | null {
  if (!d) return null;
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

/** Convert "HH:mm" to a Prisma @db.Time(0) Date. */
export function hhmmToTimeDate(hhmm: string): Date {
  return new Date(`1970-01-01T${hhmm}:00.000Z`);
}

/** Convert clinic-local "YYYY-MM-DD" + "HH:mm" (Asia/Dhaka, UTC+6) to UTC Date. */
export function dhakaLocalToUtc(dateStr: string, hhmm: string): Date {
  return new Date(`${dateStr}T${hhmm}:00${DHAKA_OFFSET}`);
}

/** Get weekday (0=Sun..6=Sat) for "YYYY-MM-DD" in Asia/Dhaka. */
export function getDhakaWeekday(dateStr: string): number {
  return dhakaLocalToUtc(dateStr, '12:00').getUTCDay();
}

/** Get clinic-local "YYYY-MM-DD" and minutes-since-midnight for a UTC Date in Asia/Dhaka. */
export function utcToDhakaParts(d: Date): {
  dateStr: string;
  weekday: number;
  minutes: number;
} {
  // Asia/Dhaka is fixed UTC+6 (no DST)
  const dhakaMs = d.getTime() + 6 * 60 * 60 * 1000;
  const shifted = new Date(dhakaMs);
  const dateStr = shifted.toISOString().slice(0, 10);
  const weekday = shifted.getUTCDay();
  const minutes = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  return { dateStr, weekday, minutes };
}

/** Half-open interval overlap: [aStart, aEnd) intersects [bStart, bEnd). */
export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && aEnd > bStart;
}
