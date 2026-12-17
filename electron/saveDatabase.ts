import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { SaveDoc } from './saveDoc';

interface SaveRow {
  slot: string;
  label: string;
  version: number;
  saved_at: string;
  day: number;
  company_name: string;
  net_worth: number;
  size_bytes: number;
  payload: string;
}

const SCHEMA_VERSION = 1;

/**
 * SQLite save storage. This class has no Electron dependency: pass the
 * user-data directory in the constructor. Tests can use a temporary folder.
 */
export class SaveDatabase {
  readonly filePath: string;
  readonly backupDir: string;
  private db: Database.Database;

  constructor(dataRoot: string) {
    const dbDir = path.join(dataRoot, 'db');
    this.backupDir = path.join(dataRoot, 'backups');
    fs.mkdirSync(dbDir, { recursive: true });
    fs.mkdirSync(this.backupDir, { recursive: true });
    this.filePath = path.join(dbDir, 'corporate-empire.sqlite');
    this.db = new Database(this.filePath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('foreign_keys = ON');
    this.migrate();
  }

  close(): void {
    if (this.db.open) this.db.close();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS saves (
        slot TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        version INTEGER NOT NULL,
        saved_at TEXT NOT NULL,
        day INTEGER NOT NULL,
        company_name TEXT NOT NULL,
        net_worth REAL NOT NULL,
        size_bytes INTEGER NOT NULL,
        payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS session_log (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, note TEXT NOT NULL);
    `);
    const row = this.db.prepare('SELECT MAX(version) AS v FROM schema_version').get() as { v: number | null };
    const current = row.v ?? 0;
    if (current < SCHEMA_VERSION) {
      this.db.prepare('INSERT OR REPLACE INTO schema_version (version, applied_at) VALUES (?, ?)').run(
        SCHEMA_VERSION,
        new Date().toISOString(),
      );
    }
    this.db.prepare('INSERT INTO session_log (created_at, note) VALUES (?, ?)').run(new Date().toISOString(), 'app-start');
  }

  list(): Array<{
    slot: string;
    label: string;
    version: number;
    savedAt: string;
    day: number;
    companyName: string;
    netWorth: number;
    sizeBytes: number;
  }> {
    const rows = this.db
      .prepare('SELECT slot, label, version, saved_at, day, company_name, net_worth, size_bytes FROM saves ORDER BY saved_at DESC')
      .all() as Omit<SaveRow, 'payload'>[];
    return rows.map((row) => ({
      slot: row.slot,
      label: row.label,
      version: row.version,
      savedAt: row.saved_at,
      day: row.day,
      companyName: row.company_name,
      netWorth: row.net_worth,
      sizeBytes: row.size_bytes,
    }));
  }

  read(slot: string): SaveDoc | null {
    const row = this.db.prepare('SELECT * FROM saves WHERE slot = ?').get(slot) as SaveRow | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.payload) as SaveDoc;
    } catch {
      const backup = this.latestBackup(slot);
      if (backup) return backup;
      throw new Error('세이브 파일이 손상되었습니다. 백업을 확인하세요.');
    }
  }

  write(doc: SaveDoc): void {
    const payload = JSON.stringify(doc);
    const existing = this.db.prepare('SELECT payload FROM saves WHERE slot = ?').get(doc.slot) as
      | { payload: string }
      | undefined;
    if (existing) this.writeBackup(doc.slot, existing.payload);

    this.db
      .prepare(
        `INSERT INTO saves (slot, label, version, saved_at, day, company_name, net_worth, size_bytes, payload)
         VALUES (@slot, @label, @version, @savedAt, @day, @companyName, @netWorth, @size, @payload)
         ON CONFLICT(slot) DO UPDATE SET
           label = excluded.label,
           version = excluded.version,
           saved_at = excluded.saved_at,
           day = excluded.day,
           company_name = excluded.company_name,
           net_worth = excluded.net_worth,
           size_bytes = excluded.size_bytes,
           payload = excluded.payload`,
      )
      .run({
        slot: doc.slot,
        label: doc.label,
        version: doc.version,
        savedAt: doc.savedAt,
        day: doc.meta.day,
        companyName: doc.meta.companyName,
        netWorth: doc.meta.netWorth,
        size: Buffer.byteLength(payload, 'utf8'),
        payload,
      });
  }

  remove(slot: string): void {
    this.db.prepare('DELETE FROM saves WHERE slot = ?').run(slot);
  }

  private writeBackup(slot: string, payload: string): void {
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      let file = path.join(this.backupDir, `${slot}-${stamp}.json`);
      let suffix = 1;
      while (fs.existsSync(file)) {
        file = path.join(this.backupDir, `${slot}-${stamp}-${suffix}.json`);
        suffix += 1;
      }
      fs.writeFileSync(file, payload, 'utf8');
      const backups = fs
        .readdirSync(this.backupDir)
        .filter((name) => name.startsWith(`${slot}-`))
        .sort()
        .reverse();
      for (const old of backups.slice(10)) fs.unlinkSync(path.join(this.backupDir, old));
    } catch {
      // A backup failure must never block a save.
    }
  }

  private latestBackup(slot: string): SaveDoc | null {
    try {
      const files = fs
        .readdirSync(this.backupDir)
        .filter((name) => name.startsWith(`${slot}-`))
        .sort()
        .reverse();
      for (const file of files) {
        try {
          return JSON.parse(fs.readFileSync(path.join(this.backupDir, file), 'utf8')) as SaveDoc;
        } catch {
          continue;
        }
      }
    } catch {
      return null;
    }
    return null;
  }
}
