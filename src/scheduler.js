// Local calendar date as "YYYY-MM-DD". Must match the timezone used to compute
// each dose's due-time below (local), so the day rolls over at local midnight —
// not UTC midnight, which would fire a whole day's doses early for users west
// of UTC.
function localDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Weekday codes indexed to match JS Date.getDay() (0 = Sunday).
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// Does this med run on the given weekday? A med with no `days` (or all 7)
// runs every day; otherwise only on the listed weekday codes.
function runsOn(med, dayCode) {
  if (!Array.isArray(med.days) || med.days.length === 0) return true;
  return med.days.includes(dayCode);
}

// Minimal daily scheduler. Ticks on an interval and fires any dose whose
// time has arrived today and hasn't been handled yet.
class Scheduler {
  constructor({ getSchedule, onFire, takenKeysToday }) {
    this.getSchedule = getSchedule;
    this.onFire = onFire;
    this.handled = new Set();
    this.timer = null;
    // Suppress doses already taken before this launch (e.g. after a restart).
    if (takenKeysToday) {
      for (const key of takenKeysToday()) this.handled.add(key);
    }
  }

  start() {
    this.tick();
    this.timer = setInterval(() => this.tick(), 30 * 1000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  // Mark a dose handled so the tick loop won't re-fire it (e.g. user took it).
  markHandled(key) {
    this.handled.add(key);
  }

  tick() {
    const now = new Date();
    const today = localDate(now);
    const dayCode = WEEKDAYS[now.getDay()];
    for (const med of this.getSchedule()) {
      if (med.enabled === false) continue;
      if (!runsOn(med, dayCode)) continue;
      for (const time of med.times || []) {
        const key = `${med.id}@${time}@${today}`;
        if (this.handled.has(key)) continue;
        const [h, m] = String(time).split(':').map(Number);
        if (Number.isNaN(h) || Number.isNaN(m)) continue;
        const due = new Date(now);
        due.setHours(h, m, 0, 0);
        if (now >= due) {
          this.handled.add(key);
          this.onFire({
            key,
            medId: med.id,
            name: med.name,
            dose: med.dose || '',
            time,
          });
        }
      }
    }
  }
}

module.exports = { Scheduler, WEEKDAYS };
