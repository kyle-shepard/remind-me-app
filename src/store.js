// Persistence: schedule config + adherence log.
// Lives in the OS userData dir so it survives updates and works when packaged.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { WEEKDAYS } = require('./scheduler');

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
// ASCII control characters (0x00-0x1F and 0x7F). Built via RegExp from an
// escaped string so the source file contains no literal control bytes.
const CONTROL_RE = new RegExp('[\\u0000-\\u001F\\u007F]', 'g');
const MAX_MEDS = 200;
const MAX_TIMES = 24;

const userDir = app.getPath('userData');
const schedulePath = path.join(userDir, 'schedule.json');
const logPath = path.join(userDir, 'adherence.jsonl');
const seedPath = path.join(__dirname, '..', 'config', 'schedule.json');

// On first run, give the user a working schedule. If data from the old PillPal
// install is present (this app was renamed from PillPal), carry it over so the
// user's existing reminders survive the rename; otherwise copy the seed.
function ensureSeed() {
  if (fs.existsSync(schedulePath)) return;
  try {
    fs.mkdirSync(userDir, { recursive: true });
    const legacyDir = path.join(app.getPath('appData'), 'pillpal');
    const legacySchedule = path.join(legacyDir, 'schedule.json');
    if (legacyDir !== userDir && fs.existsSync(legacySchedule)) {
      fs.copyFileSync(legacySchedule, schedulePath);
      const legacyLog = path.join(legacyDir, 'adherence.jsonl');
      if (fs.existsSync(legacyLog) && !fs.existsSync(logPath)) {
        fs.copyFileSync(legacyLog, logPath);
      }
      console.log('Migrated schedule from legacy PillPal data folder.');
    } else {
      fs.copyFileSync(seedPath, schedulePath);
    }
  } catch (err) {
    console.error('Failed to seed/migrate schedule:', err);
  }
}

function getSchedule() {
  try {
    const raw = fs.readFileSync(schedulePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.medications) ? parsed.medications : [];
  } catch (err) {
    console.error('Failed to read schedule:', err);
    return [];
  }
}

function logEvent(event) {
  const line = JSON.stringify({ ts: new Date().toISOString(), ...event });
  try {
    fs.appendFileSync(logPath, line + '\n');
  } catch (err) {
    console.error('Failed to write log:', err);
  }
}

// Local calendar date as "YYYY-MM-DD" (matches the key suffix the scheduler
// builds in local time).
function localDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Returns the set of dose keys already marked "taken" today, so we don't
// re-nag for doses already handled before an app restart. Matches on the
// key's own date suffix (id@time@YYYY-MM-DD) rather than the event's UTC
// timestamp, so it stays correct across timezones.
function takenKeysToday() {
  const taken = new Set();
  const today = localDate(new Date());
  if (!fs.existsSync(logPath)) return taken;
  try {
    const lines = fs.readFileSync(logPath, 'utf8').split('\n');
    for (const line of lines) {
      if (!line.trim()) continue;
      const ev = JSON.parse(line);
      if (ev.action === 'taken' && ev.key && ev.key.endsWith('@' + today)) {
        taken.add(ev.key);
      }
    }
  } catch (err) {
    console.error('Failed to parse log:', err);
  }
  return taken;
}

// --- Schedule validation & saving -----------------------------------------

// Strip control characters, collapse whitespace, trim, and cap length. Keeps
// anything the editor writes safe to render and store.
function sanitizeText(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(CONTROL_RE, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function slugify(value) {
  const slug = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'med';
}

// Validate and normalize an array of medications coming from the editor (or any
// untrusted source). Returns { ok, medications } or { ok:false, error }. Never
// throws; ids are made unique and stable so adherence-log keys stay coherent.
function validateSchedule(input) {
  if (!Array.isArray(input)) return { ok: false, error: 'Schedule must be a list of medications.' };
  if (input.length > MAX_MEDS) return { ok: false, error: `Too many medications (max ${MAX_MEDS}).` };

  const out = [];
  const usedIds = new Set();
  for (let i = 0; i < input.length; i++) {
    const med = input[i] || {};
    const name = sanitizeText(med.name, 80);
    if (!name) return { ok: false, error: `Medication #${i + 1} needs a name.` };

    const times = Array.isArray(med.times)
      ? [...new Set(med.times.filter((t) => typeof t === 'string' && TIME_RE.test(t)))]
      : [];
    if (times.length === 0) return { ok: false, error: `"${name}" needs at least one valid time (HH:MM).` };
    if (times.length > MAX_TIMES) return { ok: false, error: `"${name}" has too many times (max ${MAX_TIMES}).` };
    times.sort();

    let days = Array.isArray(med.days)
      ? [...new Set(med.days.filter((d) => WEEKDAYS.includes(d)))]
      : [];
    // All seven (or none) means "every day" — store as no restriction.
    if (days.length === 7) days = [];
    if (days.length) days.sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b));

    // Keep a provided slug-shaped id if present, else derive from the name.
    const baseId =
      typeof med.id === 'string' && /^[a-z0-9-]{1,40}$/.test(med.id) ? med.id : slugify(name);
    let unique = baseId;
    let n = 2;
    while (usedIds.has(unique)) unique = `${baseId}-${n++}`;
    usedIds.add(unique);

    const entry = {
      id: unique,
      name,
      dose: sanitizeText(med.dose, 40),
      times,
      enabled: med.enabled !== false,
    };
    if (days.length) entry.days = days;
    out.push(entry);
  }
  return { ok: true, medications: out };
}

// Validate then atomically write the schedule. Returns { ok } or { ok:false, error }.
function saveSchedule(medications) {
  const result = validateSchedule(medications);
  if (!result.ok) return result;
  const doc = {
    _comment:
      "Remind Me schedule. Edit via the tray menu (Edit schedule…). times are 24h 'HH:MM'; optional days restrict to weekdays (sun..sat); omit days for every day.",
    medications: result.medications,
  };
  try {
    fs.mkdirSync(userDir, { recursive: true });
    const tmp = schedulePath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(doc, null, 2) + '\n');
    fs.renameSync(tmp, schedulePath); // atomic replace
    return { ok: true, medications: result.medications };
  } catch (err) {
    console.error('Failed to save schedule:', err);
    return { ok: false, error: 'Could not write the schedule file.' };
  }
}

module.exports = {
  ensureSeed,
  getSchedule,
  logEvent,
  takenKeysToday,
  validateSchedule,
  saveSchedule,
  schedulePath,
  logPath,
  userDir,
};
