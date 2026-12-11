import { app, BrowserWindow, ipcMain, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SaveDatabase } from './saveDatabase';
import { validateSaveDoc } from './saveDoc';
import { registerIpcHandlers } from './ipc';

let mainWindow: BrowserWindow | null = null;
let database: SaveDatabase | null = null;
let quitting = false;
let awaitingSave = false;
let saveAck: (() => void) | null = null;

const isDev = !!process.env.VITE_DEV_SERVER_URL;
const smokeMode = process.argv.includes('--smoke-test') || process.env.CORPORATE_EMPIRE_SMOKE === '1';
const smokeDir = process.env.CORPORATE_EMPIRE_SMOKE_DIR ?? path.join(os.tmpdir(), 'corporate-empire-smoke');

const testUserData = process.env.CORPORATE_EMPIRE_USER_DATA;

if (smokeMode) {
  fs.mkdirSync(smokeDir, { recursive: true });
  app.setPath('userData', smokeDir);
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
} else if (testUserData) {
  fs.mkdirSync(testUserData, { recursive: true });
  app.setPath('userData', testUserData);
}

function writeSmokeResult(result: Record<string, unknown>): void {
  fs.writeFileSync(path.join(app.getPath('userData'), 'smoke-result.json'), JSON.stringify(result, null, 2), 'utf8');
}

/** Run the packaged binary against its real SQLite code and data folder. */
function runSmokeTest(db: SaveDatabase): void {
  try {
    const makeDoc = (day: number) =>
      validateSaveDoc({
        slot: 'autosave',
        label: 'Smoke test',
        version: 1,
        savedAt: new Date().toISOString(),
        meta: { companyName: 'Smoke Corp', day, cash: 1000, netWorth: 1000 },
        world: { smoke: true, day },
      });

    db.write(makeDoc(1));
    db.write(makeDoc(2));
    const loaded = db.read('autosave');
    if (!loaded || loaded.meta.day !== 2) throw new Error('The saved document did not load back.');
    const backups = fs.readdirSync(db.backupDir).filter((name) => name.startsWith('autosave-'));
    if (backups.length === 0) throw new Error('No backup file was created.');
    const bytes = fs.statSync(db.filePath).size;
    if (bytes <= 0) throw new Error('The SQLite file is empty.');

    db.close();
    writeSmokeResult({
      ok: true,
      dbFile: db.filePath,
      bytes,
      backups: backups.length,
      userData: app.getPath('userData'),
    });
    app.exit(0);
  } catch (error) {
    db.close();
    try {
      writeSmokeResult({ ok: false, error: error instanceof Error ? error.message : String(error) });
    } catch {
      // The process exit code still reports the failure.
    }
    app.exit(1);
  }
}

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

const gotLock = smokeMode ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app
    .whenReady()
    .then(() => {
      const saveDb = new SaveDatabase(app.getPath('userData'));
      database = saveDb;
      if (smokeMode) {
        runSmokeTest(saveDb);
        return;
      }
      registerIpcHandlers(saveDb, () => mainWindow);
      ipcMain.on('app:save-complete', () => {
        if (saveAck) saveAck();
        saveAck = null;
      });
      createWindow();

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
      });
    })
    .catch((error) => {
      if (smokeMode) {
        try {
          writeSmokeResult({ ok: false, error: error instanceof Error ? error.message : String(error) });
        } catch {
          // The process exit code still reports the failure.
        }
        app.exit(1);
        return;
      }
      console.error(error);
      app.quit();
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
