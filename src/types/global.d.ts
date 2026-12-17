export interface ElectronSaveSummary {
  slot: string;
  label: string;
  version: number;
  savedAt: string;
  day: number;
  companyName: string;
  netWorth: number;
  sizeBytes: number;
}

export interface CorporateEmpireApi {
  platform: string;
  appVersion: string;
  saves: {
    list: () => Promise<{ ok: boolean; data?: ElectronSaveSummary[]; error?: string }>;
    read: (slot: string) => Promise<{ ok: boolean; data?: unknown; error?: string }>;
    write: (doc: unknown) => Promise<{ ok: boolean; error?: string }>;
    remove: (slot: string) => Promise<{ ok: boolean; error?: string }>;
    exportFile: (
      doc: unknown,
    ) => Promise<{ ok: boolean; canceled?: boolean; filePath?: string; error?: string }>;
    importFile: () => Promise<{ ok: boolean; canceled?: boolean; data?: unknown; error?: string }>;
  };
  onRequestSave: (callback: () => void) => () => void;
  notifySaveComplete: () => void;
}

export interface FirebaseRuntimeConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

declare global {
  interface Window {
    corporateEmpire?: CorporateEmpireApi;
    /** Filled by public/firebase-config.js. Empty values disable cloud features. */
    CORPORATE_EMPIRE_FIREBASE_CONFIG?: FirebaseRuntimeConfig;
  }
}

export {};
