# Remind Me

A lightweight Windows desktop reminder for **anything** — medications,
appointments, trash day, chores. When a reminder is due, a small card slides
into the corner of your screen and **stays until you act on it** — no
auto-dismiss, harder to miss. Remind Me runs quietly from the system tray and
can start with Windows.

> Remind Me started life as a medication reminder, so it's good at recurring
> daily/weekly schedules. **It is not medical advice** — when you use it for
> medications, it's just a timer; always follow your doctor's and pharmacist's
> instructions. All your data stays on your machine.

## Features

- **Sticky corner reminders** that wait for you to mark them **Done** or **Snooze 15m**.
- **In-app editor** — add reminders, set one or more times a day, pick specific
  weekdays (or every day), enable/disable, all without touching a file.
- **Catch-up on launch** — if the app wasn't running when something was due, it
  shows the card next time it starts (unless you already marked it done today).
- **Runs in the tray**, optional start-with-Windows.
- **Silent auto-update** from GitHub Releases — installs new versions on next quit.
- **Local-first** — your reminders and history never leave your computer.

## Install

Download the latest `Remind Me Setup x.y.z.exe` from the
[Releases](https://github.com/kyle-shepard/remind-me-app/releases) page and run
it. It installs per-user (no admin prompt) and launches into your tray.

> Installers are currently unsigned, so Windows SmartScreen may show an
> "unknown publisher" prompt on first install — choose **More info → Run anyway**.
> Future updates install silently.

## Using it

Remind Me lives in the **system tray** (teal pill icon). There's no main window —
reminders appear as corner cards on schedule. Click the tray icon for the menu:

- **Test reminder now** — pops a sample card.
- **Edit schedule…** — opens the editor (see below).
- **Open data folder** — your reminders + history.
- **Edit schedule file (advanced)** — opens the raw `schedule.json`.
- **Check for updates** — manual update check.
- **Start with Windows** — toggle auto-start.
- **Quit Remind Me**.

### The editor

For each reminder you set a **name**, optional **detail**, one or more **times**
(24-hour), the **weekdays** it applies to (all selected = every day), and an
**enabled** toggle. Save, and reminders update within ~30 seconds — no restart.

## How scheduling works

Remind Me checks every 30 seconds and fires anything whose time has arrived today
and hasn't been handled yet. Days roll over at **your local midnight**. A reminder
with no weekday restriction runs every day; otherwise it only runs on the
weekdays you pick. Marking a card **Done** logs it and stops further nagging for
that item today; **Snooze** re-shows it in 15 minutes.

## Where your data lives

Both files are in your OS user-data folder (`%APPDATA%\remind-me-app`), **not** in
this repo — so they survive updates and stay private:

- `schedule.json` — your reminders (seeded from a template, or migrated from a
  previous PillPal install, on first run).
- `adherence.jsonl` — one JSON line per event (`shown` / `taken` / `snooze`).

## Roadmap

- Reminder **types** (appointment, chore, medication, generic) with type-aware UI.
- Google Calendar sync.
- One-time / interval reminders (e.g. every N days) in addition to weekly.

## Build from source

```bash
npm install        # one-time
npm start          # run from source

npm run dist       # build an installer into dist/
npm run release    # build + publish a GitHub release (maintainers; needs GH_TOKEN)
```

## Privacy & security

Remind Me loads only its own bundled files, runs renderers sandboxed with no Node
access, and validates everything the editor saves before writing it. The only
network call it makes is the optional auto-update check against GitHub Releases.
See [SECURITY.md](SECURITY.md) for details and how to report issues.

## License

[MIT](LICENSE) © 2026 Kyle Shepard
