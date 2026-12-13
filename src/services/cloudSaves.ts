import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import type { WorldState } from '../types/game';
import { valuationOf } from '../game/finance';
import { formatDate } from '../game/rng';
import { createSaveDocument, validateSaveDocument } from '../game/schemas';
import { firebaseServices } from './firebase';
import type { SaveSlotId } from './persistence';

export interface CloudSaveSummary {
  slot: string;
  label: string;
  savedAt: string;
  day: number;
  companyName: string;
  netWorth: number;
  sizeBytes: number;
}

/** Firestore rejects documents larger than 1 MiB. Keep a safety margin. */
const MAX_DOCUMENT_BYTES = 950 * 1024;

async function savesCollection(uid: string) {
  const services = await firebaseServices();
  if (!services) return null;
  return collection(services.db, 'users', uid, 'saves');
}

export function cloudSavePath(uid: string, slot: string): string {
  return `users/${uid}/saves/${slot}`;
}

export async function listCloudSaves(user: { uid: string }): Promise<CloudSaveSummary[]> {
  const collectionRef = await savesCollection(user.uid);
  if (!collectionRef) return [];
  const snapshot = await getDocs(collectionRef);
  return snapshot.docs
    .map((entry) => {
      const data = entry.data() as Partial<CloudSaveSummary> & { payload?: string };
      return {
        slot: String(data.slot ?? entry.id),
        label: String(data.label ?? entry.id),
        savedAt: String(data.savedAt ?? new Date(0).toISOString()),
        day: Number(data.day ?? 0),
        companyName: String(data.companyName ?? ''),
        netWorth: Number(data.netWorth ?? 0),
        sizeBytes: Number(data.sizeBytes ?? data.payload?.length ?? 0),
      };
    })
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function uploadCloudSave(
  user: { uid: string },
  slot: SaveSlotId,
  world: WorldState,
): Promise<{ ok: boolean; error?: string; savedAt?: string }> {
  const services = await firebaseServices();
  if (!services) return { ok: false, error: '클라우드 설정이 없습니다.' };
  const player = world.companies.find((company) => company.isPlayer);
  if (!player) return { ok: false, error: '저장할 기업이 없습니다.' };

  const netWorth = valuationOf(player, world);
  const label = `${player.name} · ${formatDate(world.clock.day)}`;
  const document = createSaveDocument(
    slot,
    world,
    {
      companyName: player.name,
      day: world.clock.day,
      cash: Math.round(player.cash),
      netWorth: Math.round(netWorth),
    },
    label,
  );
  const payload = JSON.stringify(document);
  const sizeBytes = new Blob([payload]).size;
  if (sizeBytes > MAX_DOCUMENT_BYTES) {
    return { ok: false, error: `세이브가 너무 큽니다 (${(sizeBytes / 1024).toFixed(0)}KB). 클라우드 한도는 950KB입니다.` };
  }

  try {
    await setDoc(doc(services.db, 'users', user.uid, 'saves', slot), {
      slot,
      label,
      savedAt: document.savedAt,
      day: document.meta.day,
      companyName: document.meta.companyName,
      netWorth: document.meta.netWorth,
      sizeBytes,
      owner: user.uid,
      payload,
    });
    world.lastSavedAt = document.savedAt;
    return { ok: true, savedAt: document.savedAt };
  } catch (error) {
    return { ok: false, error: describeFirestoreError(error) };
  }
}

export async function downloadCloudSave(slot: string): Promise<{ ok: true; world: WorldState } | { ok: false; error: string }> {
  const services = await firebaseServices();
  if (!services) return { ok: false, error: '클라우드 설정이 없습니다.' };
  if (!services.auth.currentUser) return { ok: false, error: 'Google 로그인이 필요합니다.' };

  try {
    const snapshot = await getDoc(doc(services.db, 'users', services.auth.currentUser.uid, 'saves', slot));
    if (!snapshot.exists()) return { ok: false, error: '클라우드에 이 슬롯의 세이브가 없습니다.' };
    const payload = (snapshot.data() as { payload?: string }).payload;
    if (typeof payload !== 'string') return { ok: false, error: '클라우드 세이브 형식이 올바르지 않습니다.' };
    const validation = validateSaveDocument(JSON.parse(payload) as unknown);
    if (!validation.ok) return validation;
    const world = validation.world;
    world.clock.speed = 1;
    world.clock.paused = false;
    world.effects = world.effects.filter((effect) => effect.daysLeft > 0);
    return { ok: true, world };
  } catch (error) {
    return { ok: false, error: describeFirestoreError(error) };
  }
}

export async function deleteCloudSave(slot: string): Promise<{ ok: boolean; error?: string }> {
  const services = await firebaseServices();
  if (!services) return { ok: false, error: '클라우드 설정이 없습니다.' };
  if (!services.auth.currentUser) return { ok: false, error: 'Google 로그인이 필요합니다.' };
  try {
    await deleteDoc(doc(services.db, 'users', services.auth.currentUser.uid, 'saves', slot));
    return { ok: true };
  } catch (error) {
    return { ok: false, error: describeFirestoreError(error) };
  }
}

export function describeFirestoreError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
  if (code === 'permission-denied') return 'Firestore 보안 규칙이 이 작업을 막았습니다. 규칙을 확인하세요.';
  if (code === 'unavailable') return '네트워크에 연결할 수 없습니다. 잠시 후 다시 시도하세요.';
  if (code === 'resource-exhausted' || code === 'invalid-argument') return '저장할 데이터가 Firestore 문서 크기 한도를 넘었습니다.';
  if (code === 'not-found') return 'Firestore 데이터베이스가 없습니다. Firebase 콘솔에서 만드세요.';
  return error instanceof Error ? error.message : '클라우드 작업에 실패했습니다.';
}
