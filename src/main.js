const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  screen,
  shell,
  nativeImage,
} = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');

// Keep a stable, clean user-data directory name ("remind-me-app") regardless of
// the display name. Must run before anything reads app.getPath('userData') —
// store.js reads it at require time, so this has to come first.
app.setName('remind-me-app');

const store = require('./store');
const { Scheduler } = require('./scheduler');

const TOAST_W = 360;
const TOAST_H = 96;
const MARGIN = 12;
const SNOOZE_MS = 15 * 60 * 1000;

let tray = null;
let scheduler = null;
let editorWin = null;
const toasts = new Map(); // key -> BrowserWindow
const doseByKey = new Map(); // key -> dose payload (for snooze re-show)

// Refuse in-page navigation and popups on any window we create — the app only
// ever loads its own bundled files, so there is no legitimate navigation.
function hardenWindow(win) {
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

// Only one instance: a second launch (e.g. from the login item) just exits.
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

// ---------------------------------------------------------------------------
// Toast windows
// ---------------------------------------------------------------------------

// Stack open toasts down from the top-left corner of the primary display.
function positionToasts() {
  const { workArea } = screen.getPrimaryDisplay();
  let y = workArea.y + MARGIN;
  for (const win of toasts.values()) {
    if (win.isDestroyed()) continue;
    const h = win.getBounds().height;
    win.setBounds({
      x: workArea.x + MARGIN,
      y,
      width: TOAST_W,
      height: h,
    });
    y += h + MARGIN;
  }
}

function showToast(dose) {
  const { key } = dose;
  doseByKey.set(key, dose);

  // Already showing this dose? Just bring it forward.
  const existing = toasts.get(key);
  if (existing && !existing.isDestroyed()) {
    existing.showInactive();
    return;
  }

  const win = new BrowserWindow({
    width: TOAST_W,
    height: TOAST_H,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    transparent: true,
    show: false,
    // Clickable, but shown via showInactive() so it never steals focus.
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  hardenWindow(win);

  // Float above fullscreen apps too.
  win.setAlwaysOnTop(true, 'screen-saver');

  win.loadFile(path.join(__dirname, 'toast', 'toast.html'), {
    query: { data: JSON.stringify(dose) },
  });

  win.once('ready-to-show', () => {
    toasts.set(key, win);
    positionToasts();
    win.showInactive();
  });

  win.on('closed', () => {
    toasts.delete(key);
    positionToasts();
  });

  store.logEvent({ action: 'shown', key, name: dose.name, time: dose.time });
}

function closeToast(key) {
  const win = toasts.get(key);
  if (win && !win.isDestroyed()) win.close();
}

// ---------------------------------------------------------------------------
// Dose actions from the toast renderer
// ---------------------------------------------------------------------------

ipcMain.on('dose-action', (_event, payload) => {
  const { key, action } = payload || {};
  if (!key) return;
  const dose = doseByKey.get(key);
  const name = dose ? dose.name : payload.name;

  if (action === 'taken') {
    store.logEvent({ action: 'taken', key, name, time: dose && dose.time });
    if (scheduler) scheduler.markHandled(key);
    closeToast(key);
  } else if (action === 'snooze') {
    store.logEvent({ action: 'snooze', key, name, time: dose && dose.time });
    closeToast(key);
    if (dose) {
      setTimeout(() => showToast(dose), SNOOZE_MS);
    }
  }
});

// ---------------------------------------------------------------------------
// Auto-start with Windows
// ---------------------------------------------------------------------------

function isAutoLaunchEnabled() {
  return app.getLoginItemSettings().openAtLogin;
}

function setAutoLaunch(enabled) {
  app.setLoginItemSettings({
    openAtLogin: enabled,
    path: process.execPath,
    // When running unpackaged via `electron .`, point the login item at the
    // app directory so electron.exe knows what to launch.
    args: process.defaultApp ? [path.resolve(process.argv[1])] : [],
  });
}

// ---------------------------------------------------------------------------
// Auto-update — silent: download in the background, install on next quit.
// Reads public GitHub Releases (see "publish" in package.json). Only runs in
// the packaged/installed app; a no-op under `npm start`.
// ---------------------------------------------------------------------------

let manualCheck = false;

function updateToast(text) {
  showToast({
    key: `update@${Date.now()}`,
    medId: 'update',
    name: text,
    dose: '',
    time: new Date().toTimeString().slice(0, 5),
  });
}

function checkForUpdates(manual) {
  if (!app.isPackaged) {
    if (manual) updateToast('Updates only run in the installed app');
    return;
  }
  manualCheck = manual;
  autoUpdater.checkForUpdates().catch((err) => {
    console.error('checkForUpdates failed:', err && err.message);
    if (manual) {
      manualCheck = false;
      updateToast('Update check failed — see logs');
    }
  });
}

function setupUpdater() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true; // pull the new version down silently
  autoUpdater.autoInstallOnAppQuit = true; // apply it the next time the app quits

  autoUpdater.on('update-available', (info) =>
    console.log('Update available:', info && info.version)
  );
  autoUpdater.on('update-not-available', () => {
    if (manualCheck) {
      manualCheck = false;
      updateToast(`You're up to date (v${app.getVersion()})`);
    }
  });
  autoUpdater.on('update-downloaded', (info) => {
    console.log('Update downloaded:', info && info.version, '— installs on quit');
    if (manualCheck) {
      manualCheck = false;
      updateToast(`Update v${info && info.version} ready — installs on next quit`);
    }
  });
  autoUpdater.on('error', (err) => {
    console.error('Updater error:', (err && err.message) || 'unknown');
    if (manualCheck) {
      manualCheck = false;
      updateToast('Update check failed — see logs');
    }
  });

  checkForUpdates(false); // on launch
  setInterval(() => checkForUpdates(false), 6 * 60 * 60 * 1000); // every 6h
}

// ---------------------------------------------------------------------------
// Schedule editor window
// ---------------------------------------------------------------------------

function openEditor() {
  if (editorWin && !editorWin.isDestroyed()) {
    editorWin.show();
    editorWin.focus();
    return;
  }
  editorWin = new BrowserWindow({
    width: 540,
    height: 680,
    minWidth: 420,
    minHeight: 420,
    title: 'Remind Me — Schedule',
    backgroundColor: '#151a23',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'editor', 'editor-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  editorWin.setMenuBarVisibility(false);
  hardenWindow(editorWin);
  editorWin.loadFile(path.join(__dirname, 'editor', 'editor.html'));
  editorWin.on('closed', () => {
    editorWin = null;
  });
}

// Read the current schedule for the editor.
ipcMain.handle('schedule:get', () => store.getSchedule());

// Validate + persist a schedule edited in the UI. store.saveSchedule does all
// the sanitization/validation; the scheduler picks up the new file on its next
// tick (within 30s), so nothing else needs poking here.
ipcMain.handle('schedule:save', (_event, medications) => store.saveSchedule(medications));

// ---------------------------------------------------------------------------
// Tray
// ---------------------------------------------------------------------------

function trayIcon() {
  const icon = nativeImage.createFromPath(
    path.join(__dirname, '..', 'assets', 'icon.png')
  );
  return icon.isEmpty() ? nativeImage.createEmpty() : icon;
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: `Remind Me v${app.getVersion()}`, enabled: false },
    { type: 'separator' },
    {
      label: 'Test reminder now',
      click: () =>
        showToast({
          key: `test@${Date.now()}`,
          medId: 'test',
          name: 'Test Reminder',
          dose: '',
          time: new Date().toTimeString().slice(0, 5),
        }),
    },
    {
      label: 'Edit schedule…',
      click: () => openEditor(),
    },
    {
      label: 'Open data folder',
      click: () => shell.openPath(store.userDir),
    },
    {
      label: 'Edit schedule file (advanced)',
      click: () => shell.openPath(store.schedulePath),
    },
    { type: 'separator' },
    {
      label: 'Check for updates',
      click: () => checkForUpdates(true),
    },
    {
      label: 'Start with Windows',
      type: 'checkbox',
      checked: isAutoLaunchEnabled(),
      click: (item) => setAutoLaunch(item.checked),
    },
    { type: 'separator' },
    { label: 'Quit Remind Me', click: () => app.quit() },
  ]);
}

function refreshTrayMenu() {
  if (tray) tray.setContextMenu(buildTrayMenu());
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

app.whenReady().then(() => {
  store.ensureSeed();

  tray = new Tray(trayIcon());
  tray.setToolTip('Remind Me');
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', refreshTrayMenu);

  // Enable auto-start by default on first ever launch.
  if (!app.getLoginItemSettings().wasOpenedAtLogin && !isAutoLaunchEnabled()) {
    setAutoLaunch(true);
  }

  scheduler = new Scheduler({
    getSchedule: store.getSchedule,
    takenKeysToday: store.takenKeysToday,
    onFire: showToast,
  });
  scheduler.start();

  setupUpdater();
});

// Keep running in the tray when all toast windows are closed.
app.on('window-all-closed', (e) => {
  e.preventDefault();
});

app.on('second-instance', () => {
  // Surface a quick confirmation if the user relaunches it.
  showToast({
    key: `running@${Date.now()}`,
    medId: 'status',
    name: 'Remind Me already running — see tray',
    dose: '',
    time: new Date().toTimeString().slice(0, 5),
  });
});
