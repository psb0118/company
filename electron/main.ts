import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SaveDatabase } from './saveDatabase';
import { registerIpcHandlers } from './ipc';

let mainWindow: BrowserWindow | null = null;
let database: SaveDatabase | null = null;
let quitting = false;
let awaitingSave = false;
let saveAck: (() => void) | null = null;

const isDev = !!process.env.VITE_DEV_SERVER_URL;

function finishQuit(): void {
  quitting = true;
  mainWindow = null;
  app.quit();
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#070b12',
    title: 'CORPORATE EMPIRE',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    const sameDevOrigin = isDev && devUrl ? url.startsWith(devUrl) : false;
    const sameAppFile = url.startsWith(pathToFileURL(path.join(__dirname, '..', 'dist')).toString());
    if (!sameDevOrigin && !sameAppFile) event.preventDefault();
  });

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('close', (event) => {
    if (quitting || !mainWindow) return;
    if (awaitingSave) {
      event.preventDefault();
      return;
    }
    awaitingSave = true;
    event.preventDefault();
    mainWindow.webContents.send('app:request-save');

    const timer = setTimeout(() => finishQuit(), 3000);
    saveAck = () => {
      clearTimeout(timer);
      saveAck = null;
      finishQuit();
    };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    const saveDb = new SaveDatabase(app.getPath('userData'));
    database = saveDb;
    registerIpcHandlers(saveDb, () => mainWindow);
    ipcMain.on('app:save-complete', () => {
      if (saveAck) saveAck();
      saveAck = null;
    });
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  quitting = true;
  app.quit();
});

app.on('before-quit', () => {
  quitting = true;
  database?.close();
  database = null;
});
