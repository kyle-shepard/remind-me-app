const { contextBridge, ipcRenderer } = require('electron');

// Bridge exposed to the toast renderer. The renderer can only send a single,
// well-shaped action message back to the main process.
contextBridge.exposeInMainWorld('remindme', {
  action: (payload) => ipcRenderer.send('dose-action', payload),
});
