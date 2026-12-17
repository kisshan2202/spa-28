/**
 * Free times for booking. Pure functions, no I/O.
 *
 * Every time is local wall-clock time in the business's time zone: dates are
 * "YYYY-MM-DD" and times "HH:MM". He is one person, so a booking at any salon
 * blocks that time everywhere.
 */

export interface Period {
  salonId: string;
  start: string; // HH:MM
  end: string; // HH:MM
}

export interface Block {
  id: string;
  start: string;
  end: string;
  note: string;
}

/** A change to one date. No entry means "usual weekly hours". */
export interface DayOverride {
  mode: 'off' | 'custom';
  periods: Period[]; // used when mode is 'custom'
}

export interface BookingRules {
  /** Minutes between offered start times. */
  slotStep: number;
  /** Break kept free after each booking. */
  buffer: number;
  /** How soon a customer can book, in minutes from now. */
  minNotice: number;
  /** How many days ahead customers can book. */
  horizonDays: number;
}

export interface Schedule {
  timezone: string;
  /** Index 0 = Sunday ... 6 = Saturday. */
  weekly: Period[][];
  overrides: Record<string, DayOverride>;
  blocks: Record<string, Block[]>;
  rules: BookingRules;
}

/** The parts of a booking that take up time. */
export interface BusyBooking {
  time: string;
  duration: number;
  status: string;
}

export const ACTIVE_STATUSES = new Set(['confirmed', 'done', 'no_show']);

export const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function toMin(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function fromMin(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

function dateToUtc(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function isRealDate(date: string): boolean {
  if (!DATE_RE.test(date)) return false;
  const d = new Date(dateToUtc(date));
  return d.toISOString().slice(0, 10) === date;
}

export function addDays(date: string, days: number): string {
  return new Date(dateToUtc(date) + days * 86400000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((dateToUtc(to) - dateToUtc(from)) / 86400000);
}

export function weekday(date: string): number {
  return new Date(dateToUtc(date)).getUTCDay();
}

/** Today's date and the minutes since midnight, in the given time zone. */
export function nowIn(timezone: string, at: Date = new Date()): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Working periods for one date, after day offs and changed hours. */
export function periodsFor(schedule: Schedule, date: string): Period[] {
  const override = schedule.overrides[date];
  if (override) return override.mode === 'off' ? [] : override.periods;
  return schedule.weekly[weekday(date)] || [];
}

export interface SlotQuery {
  schedule: Schedule;
  date: string;
  salonId: string;
  duration: number;
  /** Bookings already on this date (any salon). */
  bookings: BusyBooking[];
  now: { date: string; minutes: number };
}

/** Start times a customer can book on one date, in order. */
export function availableTimes({ schedule, date, salonId, duration, bookings, now }: SlotQuery): string[] {
  const { rules } = schedule;
  const dayOffset = daysBetween(now.date, date);
  if (dayOffset < 0 || dayOffset > rules.horizonDays) return [];
  const earliest = now.minutes + rules.minNotice - dayOffset * 1440; // in this date's minutes

  const busy = bookings
    .filter((b) => ACTIVE_STATUSES.has(b.status))
    .map((b) => ({ start: toMin(b.time), end: toMin(b.time) + b.duration + rules.buffer }));
  const blocked = (schedule.blocks[date] || []).map((b) => ({ start: toMin(b.start), end: toMin(b.end) }));

  const fits = (t: number) =>
    t >= earliest &&
    busy.every((b) => t + duration + rules.buffer <= b.start || t >= b.end) &&
    blocked.every((b) => t + duration <= b.start || t >= b.end);

  const out = new Set<number>();
  for (const p of periodsFor(schedule, date)) {
    if (p.salonId !== salonId) continue;
    const start = toMin(p.start);
    const end = toMin(p.end);
    // Regular start times, plus the moment a booking or blocked time ends, so no time is wasted.
    const candidates = new Set<number>();
    for (let t = start; t + duration <= end; t += rules.slotStep) candidates.add(t);
    for (const b of [...busy, ...blocked]) if (b.end > start && b.end + duration <= end) candidates.add(b.end);
    for (const t of candidates) if (t + duration <= end && fits(t)) out.add(t);
  }
  return [...out].sort((a, b) => a - b).map(fromMin);
}
