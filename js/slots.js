// Slot engine (client-side)
// - Reads weekly availability + optional per-date exception
// - Generates slots for a given date range
// - Excludes slots that overlap existing appointments

const DOW_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function pad2(n) {
  return String(n).padStart(2, "0");
}

export function toISODateLocal(date) {
  // Returns YYYY-MM-DD using local time
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  return `${y}-${m}-${d}`;
}

function parseHHMM(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) throw new Error(`Invalid time: ${hhmm}`);
  return { h, m };
}

function makeLocalDateTime(isoDate, hhmm) {
  // isoDate: YYYY-MM-DD, hhmm: HH:MM
  const { h, m } = parseHHMM(hhmm);
  const [Y, M, D] = isoDate.split("-").map(Number);
  return new Date(Y, M - 1, D, h, m, 0, 0); // local time
}

function overlaps(aStart, aEnd, bStart, bEnd) {
  // overlap if start < otherEnd && otherStart < end
  return aStart < bEnd && bStart < aEnd;
}

export function generateSlotsForDate({
  isoDate,
  weekly,
  exceptions,
  slotDurationMin,
}) {
  // Determine availability windows for this date
  const d = makeLocalDateTime(isoDate, "00:00");
  const dowKey = DOW_KEYS[d.getDay()];

  // exceptions[YYYY-MM-DD] overrides weekly
  const windows =
    (exceptions && Object.prototype.hasOwnProperty.call(exceptions, isoDate))
      ? exceptions[isoDate]
      : (weekly?.[dowKey] ?? []);

  const slots = [];
  for (const w of windows) {
    const windowStart = makeLocalDateTime(isoDate, w.start);
    const windowEnd = makeLocalDateTime(isoDate, w.end);

    if (!(windowStart < windowEnd)) continue;

    let cur = new Date(windowStart);
    while (cur.getTime() + slotDurationMin * 60 * 1000 <= windowEnd.getTime()) {
      const start = new Date(cur);
      const end = new Date(cur.getTime() + slotDurationMin * 60 * 1000);
      slots.push({
        isoDate,
        startLocal: start,
        endLocal: end,
        // Store ISO UTC strings for persistence and comparisons
        startISO: start.toISOString(),
        endISO: end.toISOString(),
      });
      cur = end;
    }
  }
  return slots;
}

export function generateSlotsForRange({
  startDateLocal, // Date at local midnight
  days,
  weekly,
  exceptions,
  slotDurationMin,
}) {
  const all = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(startDateLocal);
    d.setDate(d.getDate() + i);
    const isoDate = toISODateLocal(d);
    all.push(
      ...generateSlotsForDate({ isoDate, weekly, exceptions, slotDurationMin })
    );
  }
  return all;
}

export function excludeBookedSlots(slots, appointments) {
  // appointments: [{startISO, endISO, status}]
  const active = (appointments ?? []).filter(a => (a.status ?? "booked") !== "cancelled");

  return slots.filter(s => {
    const sStart = new Date(s.startISO);
    const sEnd = new Date(s.endISO);

    for (const a of active) {
      const aStart = new Date(a.startISO || a.start);
      const aEnd = new Date(a.endISO || a.end);
      if (overlaps(sStart, sEnd, aStart, aEnd)) return false;
    }
    return true;
  });
}
