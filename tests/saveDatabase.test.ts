import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SaveDatabase } from '../electron/saveDatabase';
import type { SaveDoc } from '../electron/saveDoc';
import { createNewGame } from '../src/game/founding';
import { createSaveDocument } from '../src/game/schemas';
import type { FoundingConfig } from '../src/types/game';

const config: FoundingConfig = {
  companyName: '저장테스트',
  ceoName: '테스터',
  logoGlyph: '🚀',
  color: '#38bdf8',
  hqCity: '서울',
  industry: 'it',
  initialCapital: 10_000_000_000,
  description: '저장 계층 테스트',
  strategy: 'growth',
  difficulty: 'normal',
};

function makeDoc(slot = 'slot1', day = 0): SaveDoc {
  const world = createNewGame(config);
  world.clock.day = day;
  const player = world.companies.find((company) => company.isPlayer)!;
  const doc = createSaveDocument(
    slot,
    world,
    {
      companyName: player.name,
      day,
      cash: player.cash,
      netWorth: 100_000_000_000,
    },
    `${player.name} · day ${day}`,
  );
  return doc as unknown as SaveDoc;
}

function backupFiles(db: SaveDatabase, slot: string): string[] {
  return fs.readdirSync(db.backupDir).filter((name) => name.startsWith(`${slot}-`));
}

describe('SQLite save database', () => {
  let root: string;
  let db: SaveDatabase;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'corporate-empire-db-'));
    db = new SaveDatabase(root);
  });

  afterEach(() => {
    db.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it('creates its own folders and starts empty', () => {
    expect(fs.existsSync(db.filePath)).toBe(true);
    expect(fs.statSync(db.backupDir).isDirectory()).toBe(true);
    expect(db.list()).toEqual([]);
    expect(db.read('slot1')).toBeNull();
  });

  it('round-trips a save and lists its metadata', () => {
    const doc = makeDoc('slot1', 42);
    db.write(doc);

    const loaded = db.read('slot1');
    expect(loaded?.meta.day).toBe(42);
    const originalCompanies = (doc.world as { companies: unknown[] }).companies;
    const loadedCompanies = (loaded!.world as { companies: unknown[] }).companies;
    expect(loadedCompanies).toHaveLength(originalCompanies.length);
    expect(loaded?.label).toBe(doc.label);

    const rows = db.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      slot: 'slot1',
      label: doc.label,
      day: 42,
      companyName: doc.meta.companyName,
    });
    expect(rows[0].sizeBytes).toBeGreaterThan(1000);
  });

  it('keeps the previous save as a backup when overwriting', () => {
    db.write(makeDoc('slot1', 10));
    db.write(makeDoc('slot1', 20));

    expect(db.read('slot1')?.meta.day).toBe(20);
    const files = backupFiles(db, 'slot1');
    expect(files).toHaveLength(1);
    const backup = JSON.parse(fs.readFileSync(path.join(db.backupDir, files[0]), 'utf8')) as SaveDoc;
    expect(backup.meta.day).toBe(10);
  });

  it('keeps at most ten backups per slot', () => {
    for (let day = 0; day < 14; day += 1) {
      db.write(makeDoc('slot2', day));
    }
    expect(backupFiles(db, 'slot2')).toHaveLength(10);
  });

  it('recovers the latest backup when the stored payload is corrupt', () => {
    db.write(makeDoc('slot1', 10));
    db.write(makeDoc('slot1', 20));

    const probe = new Database(db.filePath);
    probe.prepare('UPDATE saves SET payload = ? WHERE slot = ?').run('{broken json', 'slot1');
    probe.close();

    const recovered = db.read('slot1');
    expect(recovered?.meta.day).toBe(10);
    expect(recovered?.label).toContain('day 10');
  });

  it('deletes a save slot without touching other slots', () => {
    db.write(makeDoc('slot1', 1));
    db.write(makeDoc('slot3', 3));
    db.remove('slot1');

    expect(db.read('slot1')).toBeNull();
    expect(db.read('slot3')?.meta.day).toBe(3);
  });

  it('persists data after the database is closed and reopened', () => {
    db.write(makeDoc('slot2', 77));
    db.close();
    db = new SaveDatabase(root);

    expect(db.read('slot2')?.meta.day).toBe(77);
    expect(db.list()).toHaveLength(1);
  });
});
