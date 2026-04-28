/**
 * Preload Script
 * Safely exposes selected Node/Electron APIs to the renderer via contextBridge.
 * This is the ONLY bridge between renderer and main process.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Config
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (data) => ipcRenderer.invoke('save-config', data),
  getServerUrl: () => ipcRenderer.invoke('get-server-url'),

  // Screen capture
  getScreenSources: () => ipcRenderer.invoke('get-screen-sources'),

  // File dialogs
  saveFileDialog: (name) => ipcRenderer.invoke('save-file-dialog', name),
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),

  // Native notifications
  showNotification: (title, body) => ipcRenderer.send('show-notification', { title, body }),
});
