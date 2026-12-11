import type { WorldState } from '../types/game';
import { createSaveDocument, validateSaveDocument, type SaveDocument } from '../game/schemas';
import { valuationOf } from '../game/finance';
import { formatDate } from '../game/rng';

const LS_SAVES = 'corporate-empire:saves';
const LS_SETTINGS = 'corporate-empire:client-settings';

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

export type SaveSlotId = 'autosave' | 'slot1' | 'slot2' | 'slot3';
export const SAVE_SLOTS: Array<{ id: SaveSlotId; label: string }> = [
  { id: 'autosave', label: '자동 저장' },
  { id: 'slot1', label: '슬롯 1' },
  { id: 'slot2', label: '슬롯 2' },
  { id: 'slot3', label: '슬롯 3' },
];

function bridge() {
  return typeof window !== 'undefined' ? window.corporateEmpire : undefined;
}

export function storageMode(): 'sqlite' | 'browser' {
  return bridge() ? 'sqlite' : 'browser';
}

function readBrowserSaves(): Record<string, SaveDocument> {
  try {
    const raw = localStorage.getItem(LS_SAVES);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SaveDocument>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeBrowserSaves(records: Record<string, SaveDocument>): void {
  localStorage.setItem(LS_SAVES, JSON.stringify(records));
}

function summaryFromDoc(doc: SaveDocument): SaveSummary {
  const payload = JSON.stringify(doc);
  return {
    slot: doc.slot,
    label: doc.label,
    version: doc.version,
    savedAt: doc.savedAt,
    day: doc.meta.day,
    companyName: doc.meta.companyName,
    netWorth: doc.meta.netWorth,
    sizeBytes: new Blob([payload]).size,
  };
}

export async function listSaves(): Promise<SaveSummary[]> {
  const api = bridge();
  if (api) {
    try {
      const result = await api.saves.list();
      if (!result.ok || !result.data) return [];
      return result.data
        .map((row) => ({
          slot: row.slot,
          label: row.label,
          version: row.version,
          savedAt: row.savedAt,
          day: row.day,
          companyName: row.companyName,
          netWorth: row.netWorth,
          sizeBytes: row.sizeBytes,
        }))
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    } catch {
      return [];
    }
  }
  const records = readBrowserSaves();
  return Object.values(records)
    .map(summaryFromDoc)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function saveWorld(
  slot: SaveSlotId,
  world: WorldState,
): Promise<{ ok: boolean; error?: string; savedAt?: string }> {
  const player = world.companies.find((company) => company.isPlayer);
  if (!player) return { ok: false, error: '저장할 기업이 없습니다.' };
  const netWorth = valuationOf(player, world);
  const label = `${player.name} · ${formatDate(world.clock.day)}`;
  const doc = createSaveDocument(slot, world, {
    companyName: player.name,
    day: world.clock.day,
    cash: Math.round(player.cash),
    netWorth: Math.round(netWorth),
  }, label);
  const api = bridge();
  if (api) {
    const result = await api.saves.write(doc);
    if (!result.ok) return { ok: false, error: result.error ?? '저장에 실패했습니다.' };
    world.lastSavedAt = doc.savedAt;
    return { ok: true, savedAt: doc.savedAt };
  }
  try {
    const records = readBrowserSaves();
    records[slot] = doc;
    writeBrowserSaves(records);
    world.lastSavedAt = doc.savedAt;
    return { ok: true, savedAt: doc.savedAt };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '브라우저 저장 공간이 부족합니다.' };
  }
}

export async function loadWorld(slot: string): Promise<{ ok: true; world: WorldState } | { ok: false; error: string }> {
  const api = bridge();
  let raw: unknown;
  if (api) {
    const result = await api.saves.read(slot);
    if (!result.ok || !result.data) return { ok: false, error: result.error ?? '저장 데이터가 없습니다.' };
    raw = result.data;
  } else {
    raw = readBrowserSaves()[slot];
    if (!raw) return { ok: false, error: '저장 데이터가 없습니다.' };
  }
  const validation = validateSaveDocument(raw);
  if (!validation.ok) return validation;
  const world = validation.world;
  world.clock.speed = 1;
  world.clock.paused = false;
  world.effects = world.effects.filter((effect) => effect.daysLeft > 0);
  return { ok: true, world };
}

export async function deleteSave(slot: string): Promise<{ ok: boolean; error?: string }> {
  const api = bridge();
  if (api) {
    const result = await api.saves.remove(slot);
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  }
  const records = readBrowserSaves();
  delete records[slot];
  writeBrowserSaves(records);
  return { ok: true };
}

export async function exportSave(world: WorldState): Promise<{ ok: boolean; message: string }> {
  const player = world.companies.find((company) => company.isPlayer);
  if (!player) return { ok: false, message: '내보낼 기업이 없습니다.' };
  const doc = createSaveDocument(
    'slot1',
    world,
    {
      companyName: player.name,
      day: world.clock.day,
      cash: Math.round(player.cash),
      netWorth: Math.round(valuationOf(player, world)),
    },
    player.name,
  );
  const api = bridge();
  if (api) {
    const result = await api.saves.exportFile(doc);
    if (result.canceled) return { ok: false, message: '내보내기를 취소했습니다.' };
    if (!result.ok) return { ok: false, message: result.error ?? '내보내기에 실패했습니다.' };
    return { ok: true, message: `세이브 파일을 내보냈습니다: ${result.filePath ?? ''}` };
  }
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `corporate-empire-${player.name}-day${world.clock.day}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  return { ok: true, message: '세이브 파일을 다운로드했습니다.' };
}

export async function importSaveText(text: string): Promise<{ ok: true; world: WorldState } | { ok: false; error: string }> {
  try {
    const raw = JSON.parse(text) as unknown;
    const validation = validateSaveDocument(raw);
    if (!validation.ok) return validation;
    const world = validation.world;
    world.clock.paused = true;
    world.clock.speed = 0;
    return { ok: true, world };
  } catch {
    return { ok: false, error: 'JSON 파일을 해석할 수 없습니다.' };
  }
}

export async function pickSaveFile(): Promise<{ ok: true; world: WorldState } | { ok: false; error: string; canceled?: boolean }> {
  const api = bridge();
  if (api) {
    const result = await api.saves.importFile();
    if (result.canceled) return { ok: false, error: '불러오기를 취소했습니다.', canceled: true };
    if (!result.ok || !result.data) return { ok: false, error: result.error ?? '파일을 읽을 수 없습니다.' };
    const validation = validateSaveDocument(result.data);
    if (!validation.ok) return validation;
    validation.world.clock.paused = true;
    validation.world.clock.speed = 0;
    return { ok: true, world: validation.world };
  }
  return { ok: false, error: '브라우저 모드에서는 파일 선택이 필요합니다.' };
}

export function getClientSettings(): { lastScreen?: string } {
  try {
    return JSON.parse(localStorage.getItem(LS_SETTINGS) ?? '{}') as { lastScreen?: string };
  } catch {
    return {};
  }
}

export function setClientSettings(settings: { lastScreen?: string }): void {
  try {
    localStorage.setItem(LS_SETTINGS, JSON.stringify(settings));
  } catch {
    // Settings are cosmetic; ignore storage errors.
  }
}

export async function getStorageInfo(): Promise<{ mode: string; paths?: { userData: string; dbFile: string; backups: string } } | null> {
  const api = bridge();
  if (!api) return { mode: '브라우저 저장소 (localStorage) — 미리보기 모드' };
  return { mode: 'SQLite (사용자 데이터 폴더)' };
}
