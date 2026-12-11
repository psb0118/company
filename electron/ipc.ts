import { app, dialog, ipcMain } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import fs from 'node:fs';
import type { SaveDatabase } from './saveDatabase';
import { assertSaveSlot, MAX_SAVE_BYTES, validateSaveDoc } from './saveDoc';

function assertTrustedSender(event: IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url ?? '';
  return url.startsWith('file://') || url.startsWith('http://localhost:3000') || url.startsWith('http://127.0.0.1:3000');
}

export function registerIpcHandlers(db: SaveDatabase, getWindow: () => Electron.BrowserWindow | null): void {
  const guard = (event: IpcMainInvokeEvent) => {
    if (!assertTrustedSender(event)) throw new Error('신뢰할 수 없는 요청입니다.');
  };

  const handle = (channel: string, fn: (...args: unknown[]) => Promise<unknown> | unknown) => {
    // Remove any previous handler (hot reload safety).
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, async (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      try {
        guard(event);
        return await fn(...args);
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : '알 수 없는 오류' };
      }
    });
  };

  handle('app:info', () => ({
    ok: true,
    data: {
      version: app.getVersion(),
      userData: app.getPath('userData'),
      dbFile: db.filePath,
      backups: db.backupDir,
    },
  }));

  handle('saves:list', () => ({ ok: true, data: db.list() }));

  handle('saves:read', (slot: unknown) => {
    const doc = db.read(assertSaveSlot(slot));
    if (!doc) return { ok: false, error: '저장 데이터가 없습니다.' };
    return { ok: true, data: validateSaveDoc(doc) };
  });

  handle('saves:write', (raw: unknown) => {
    const doc = validateSaveDoc(raw);
    db.write(doc);
    return { ok: true, data: { savedAt: doc.savedAt, slot: doc.slot } };
  });

  handle('saves:delete', (slot: unknown) => {
    db.remove(assertSaveSlot(slot));
    return { ok: true };
  });

  handle('saves:export', async (raw: unknown) => {
    const doc = validateSaveDoc(raw);
    const win = getWindow();
    const options: Electron.SaveDialogOptions = {
      title: '세이브 내보내기',
      defaultPath: `corporate-empire-${doc.meta.companyName}-day${doc.meta.day}.json`,
      filters: [{ name: 'Corporate Empire Save', extensions: ['json'] }],
      properties: ['createDirectory', 'showOverwriteConfirmation'],
    };
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(result.filePath, JSON.stringify(doc, null, 2), 'utf8');
    return { ok: true, filePath: result.filePath };
  });

  handle('saves:import', async () => {
    const win = getWindow();
    const options: Electron.OpenDialogOptions = {
      title: '세이브 불러오기',
      filters: [{ name: 'Corporate Empire Save', extensions: ['json'] }],
      properties: ['openFile'],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return { ok: false, canceled: true };
    const raw = fs.readFileSync(result.filePaths[0], 'utf8');
    if (Buffer.byteLength(raw, 'utf8') > MAX_SAVE_BYTES) throw new Error('세이브 데이터가 너무 큽니다.');
    return { ok: true, data: validateSaveDoc(JSON.parse(raw)) };
  });
}
