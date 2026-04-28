/**
 * Electron Main Process (main.js)
 * Creates the app window, handles IPC, and manages system tray.
 */
const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, shell, desktopCapturer, dialog } = require('electron');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');

// ── Config ────────────────────────────────────────────────────────────────────
const CONFIG_PATH = path.join(app.getPath('userData'), 'device_config.json');
const SERVER_URL = 'http://localhost:5000';

let mainWindow = null;
let tray = null;

// ── Load or create device config ──────────────────────────────────────────────
function loadConfig() {
  if (fs.existsSync(CONFIG_PATH)) {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  }
  // First launch: create a blank config (device_id will come from server)
  const config = { device_id: null, token: null };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
  return config;
}

function saveConfig(data) {
  const existing = loadConfig();
  const updated = { ...existing, ...data };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(updated, null, 2));
}

// ── Create main window ────────────────────────────────────────────────────────
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 800,
    minHeight: 560,
    title: 'SPY Remote Desktop',
    backgroundColor: '#0f0f1a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: path.join(__dirname, 'assets', 'icon.png'),
    show: false, // Show after ready-to-show
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => mainWindow.show());

  // Open DevTools in dev mode
  if (process.env.NODE_ENV === 'development') {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on('close', (e) => {
    // Minimize to tray instead of quitting
    e.preventDefault();
    mainWindow.hide();
  });
}

// ── System Tray ───────────────────────────────────────────────────────────────
function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'tray_icon.png');
  const trayIcon = fs.existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath)
    : nativeImage.createEmpty();

  tray = new Tray(trayIcon);
  tray.setToolTip('SPY Remote Desktop');

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Open SPY', click: () => mainWindow.show() },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.isQuitting = true; app.quit(); } },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => mainWindow.show());
}

// ── IPC Handlers ──────────────────────────────────────────────────────────────

// Get stored config
ipcMain.handle('get-config', () => loadConfig());

// Save config (device_id, token, etc.)
ipcMain.handle('save-config', (_, data) => { saveConfig(data); return true; });

// Get server URL
ipcMain.handle('get-server-url', () => SERVER_URL);

// Screen capture sources for WebRTC
ipcMain.handle('get-screen-sources', async () => {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: 320, height: 180 },
  });
  return sources.map((s) => ({
    id: s.id,
    name: s.name,
    thumbnail: s.thumbnail.toDataURL(),
  }));
});

// File save dialog
ipcMain.handle('save-file-dialog', async (_, defaultName) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: defaultName,
  });
  return result.filePath || null;
});

// Open file dialog
ipcMain.handle('open-file-dialog', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
  });
  return result.filePaths || [];
});

// Show OS notification
ipcMain.on('show-notification', (_, { title, body }) => {
  const { Notification } = require('electron');
  if (Notification.isSupported()) {
    new Notification({ title, body }).show();
  }
});

// ── App lifecycle ─────────────────────────────────────────────────────────────
app.whenReady().then(() => {
  createWindow();
  createTray();
});

app.on('before-quit', () => { app.isQuitting = true; });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
