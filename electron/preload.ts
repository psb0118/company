import { contextBridge, ipcRenderer } from 'electron';

const SAVE_CHANNELS = {
  list: 'saves:list',
  read: 'saves:read',
  write: 'saves:write',
  remove: 'saves:delete',
  export: 'saves:export',
  import: 'saves:import',
} as const;

export interface SaveSummary {
  slot: string;
  label: string;
  version: number;
  savedAt: string;
  day: number;
  companyName: string;
  netWorth: number;
  sizeBytes: number;
}

const api = {
  platform: process.platform as string,
  appVersion: process.env.npm_package_version ?? '1.0.0',
  saves: {
    list: (): Promise<{ ok: boolean; data?: SaveSummary[]; error?: string }> => ipcRenderer.invoke(SAVE_CHANNELS.list),
    read: (slot: string): Promise<{ ok: boolean; data?: unknown; error?: string }> =>
      ipcRenderer.invoke(SAVE_CHANNELS.read, slot),
    write: (doc: unknown): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke(SAVE_CHANNELS.write, doc),
    remove: (slot: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke(SAVE_CHANNELS.remove, slot),
    exportFile: (doc: unknown): Promise<{ ok: boolean; canceled?: boolean; filePath?: string; error?: string }> =>
      ipcRenderer.invoke(SAVE_CHANNELS.export, doc),
    importFile: (): Promise<{ ok: boolean; canceled?: boolean; data?: unknown; error?: string }> =>
      ipcRenderer.invoke(SAVE_CHANNELS.import),
  },
  onRequestSave: (cb: () => void): (() => void) => {
    const handler = () => cb();
    ipcRenderer.on('app:request-save', handler);
    return () => ipcRenderer.removeListener('app:request-save', handler);
  },
  notifySaveComplete: (): void => {
    ipcRenderer.send('app:save-complete');
  },
};

contextBridge.exposeInMainWorld('corporateEmpire', api);
