export const CLINIC_TZ = 'Asia/Dhaka';

/** Today's YYYY-MM-DD in Asia/Dhaka (UTC+6). */
export function getDhakaTodayStr(): string {
  const now = new Date();
  const shifted = new Date(now.getTime() + 6 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

/** Shift YYYY-MM-DD by deltaDays. */
export function addDays(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/** Get weekday (0=Sun..6=Sat) for YYYY-MM-DD in Asia/Dhaka. */
export function getWeekday(dateStr: string): number {
  return new Date(`${dateStr}T12:00:00+06:00`).getUTCDay();
}

/** Format ISO UTC timestamp to HH:mm in Asia/Dhaka. */
export function formatDhakaTime(iso: string): string {
  const shifted = new Date(new Date(iso).getTime() + 6 * 60 * 60 * 1000);
  const h = String(shifted.getUTCHours()).padStart(2, '0');
  const m = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

/** Minutes since midnight in Asia/Dhaka for an ISO timestamp. */
export function isoToDhakaMinutes(iso: string): number {
  const shifted = new Date(new Date(iso).getTime() + 6 * 60 * 60 * 1000);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

/** Parse "HH:mm" into minutes since midnight. */
export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Format YYYY-MM-DD as readable label e.g. "Fri, 25 Dec". */
export function formatDateShort(dateStr: string): {
  dayName: string;
  dayNum: string;
  monthShort: string;
  full: string;
} {
  const d = new Date(`${dateStr}T12:00:00Z`);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const dayName = days[d.getUTCDay()];
  const dayNum = String(d.getUTCDate());
  const monthShort = months[d.getUTCMonth()];
  return {
    dayName,
    dayNum,
    monthShort,
    full: `${dayName}, ${dayNum} ${monthShort} ${d.getUTCFullYear()}`,
  };
}
