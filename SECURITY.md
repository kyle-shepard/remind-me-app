# Security Policy

## Reporting a vulnerability

Please report security issues privately via GitHub's
[security advisories](https://github.com/kyle-shepard/remind-me-app/security/advisories/new)
rather than opening a public issue. You'll get a response as soon as
practical. This is a small personal-scale project, so please be patient.

## Security posture

Remind Me is a local desktop app. It is designed to keep its attack surface small:

- **No remote content.** Every window loads only files bundled with the app.
  There is no in-app browser, no remote URLs, and navigation/popups are blocked.
- **Renderer isolation.** All windows run with `contextIsolation: true`,
  `nodeIntegration: false`, and `sandbox: true`. Renderers have no Node access;
  they talk to the main process only through a tiny, explicit preload bridge.
- **Validated input.** Anything the schedule editor saves is validated and
  sanitized in the main process before it is written to disk (times must be
  `HH:MM`, text is stripped of control characters and length-capped, ids are
  re-derived). The renderer cannot write arbitrary files.
- **Local data only.** Your schedule and adherence log live in your OS
  user-data folder and never leave your machine. The one exception is the
  optional auto-updater (below).

## Auto-update

The installed app checks GitHub Releases for newer versions and can install
them automatically. This is the only outbound network call Remind Me makes. The
update feed is public and read-only; no credentials are sent.

Release installers are currently **unsigned**, so Windows SmartScreen may warn
on first install. Verifying release artifacts against the published checksums
is recommended until code-signing is in place.

## Supported versions

Only the latest release receives fixes.
