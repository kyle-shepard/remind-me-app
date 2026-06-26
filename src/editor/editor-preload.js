// Minimal, sandboxed bridge for the schedule editor. Exposes only what the
// editor UI needs — no Node, no fs, no ipcRenderer — and all writes go through
// the main process where they're validated before touching disk.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('remindme', {
  getSchedule: () => ipcRenderer.invoke('schedule:get'),
  saveSchedule: (medications) => ipcRenderer.invoke('schedule:save', medications),
});
