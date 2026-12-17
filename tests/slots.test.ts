import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Schedule, addDays, availableTimes, nowIn } from '../server/slots';

// Monday: salon a in the morning, salon b in the afternoon.
const s: Schedule = {
  timezone: 'Indian/Mauritius',
  weekly: [[], [{ salonId: 'a', start: '09:00', end: '12:00' }, { salonId: 'b', start: '13:00', end: '15:00' }], [], [], [], [], []],
  overrides: {},
  blocks: {},
  rules: { slotStep: 30, buffer: 15, minNotice: 120, horizonDays: 30 },
};
const mon = '2026-12-21'; // a Monday
const now = { date: '2026-12-17', minutes: 600 };

test('free times', () => {
  const now = { date: '2026-12-17', minutes: 600 };
  // Plain day, 60 min at salon a: 9:00..11:00
  assert.deepEqual(availableTimes({ schedule: s, date: mon, salonId: 'a', duration: 60, bookings: [], now }), ['09:00', '09:30', '10:00', '10:30', '11:00']);
  // Salon b only afternoon
  assert.deepEqual(availableTimes({ schedule: s, date: mon, salonId: 'b', duration: 60, bookings: [], now }), ['13:00', '13:30', '14:00']);
  // Booking 9:30-10:30 + 15 min break -> next free 10:45 (right after), 11:00; nothing that would run into it
  assert.deepEqual(availableTimes({ schedule: s, date: mon, salonId: 'a', duration: 60, bookings: [{ time: '09:30', duration: 60, status: 'confirmed' }], now }), ['10:45', '11:00']);
  // Cancelled bookings free the time
  assert.equal(availableTimes({ schedule: s, date: mon, salonId: 'a', duration: 60, bookings: [{ time: '09:30', duration: 60, status: 'cancelled' }], now }).length, 5);
  // Booking at the other salon blocks him too (he's one person)
  assert.deepEqual(availableTimes({ schedule: s, date: mon, salonId: 'b', duration: 60, bookings: [{ time: '13:30', duration: 30, status: 'confirmed' }], now }), []);
  // Busy time 10:00-10:30
  assert.deepEqual(availableTimes({ schedule: { ...s, blocks: { [mon]: [{ id: 'x', start: '10:00', end: '10:30', note: '' }] } }, date: mon, salonId: 'a', duration: 60, bookings: [], now }), ['09:00', '10:30', '11:00']);
  // Day off
  assert.deepEqual(availableTimes({ schedule: { ...s, overrides: { [mon]: { mode: 'off', periods: [] } } }, date: mon, salonId: 'a', duration: 60, bookings: [], now }), []);
  // Changed hours
  assert.deepEqual(availableTimes({ schedule: { ...s, overrides: { [mon]: { mode: 'custom', periods: [{ salonId: 'b', start: '16:00', end: '17:00' }] } } }, date: mon, salonId: 'b', duration: 60, bookings: [], now }), ['16:00']);
  // Minimum notice: now is Mon 08:00, 2h notice -> from 10:00
  assert.deepEqual(availableTimes({ schedule: s, date: mon, salonId: 'a', duration: 60, bookings: [], now: { date: mon, minutes: 480 } }), ['10:00', '10:30', '11:00']);
  // Past and beyond horizon
  assert.deepEqual(availableTimes({ schedule: s, date: mon, salonId: 'a', duration: 60, bookings: [], now: { date: '2026-12-22', minutes: 0 } }), []);
  assert.deepEqual(availableTimes({ schedule: s, date: addDays(mon, 35), salonId: 'a', duration: 60, bookings: [], now }), []);
});

test('nowIn gives a date and minutes in the time zone', () => {
  const n = nowIn('Indian/Mauritius');
  assert.match(n.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(n.minutes >= 0 && n.minutes < 1440);
});
