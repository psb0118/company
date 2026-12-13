import { useCallback, useEffect, useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import { useGameStore } from '../../store/gameStore';
import { useWorld } from '../../store/gameStore';
import { FIREBASE_CONFIG_FIELDS, firebaseConfigured, firebaseProjectId } from '../../services/firebase';
import type { CloudSaveSummary } from '../../services/cloudSaves';
import { SAVE_SLOTS, type SaveSlotId } from '../../services/persistence';
import { formatDate, moneyShort } from '../../game/rng';
import { Badge, Button, ConfirmButton, Empty, InfoNote, KeyValue, Panel } from '../ui';

export function CloudSavesPanel() {
  const world = useWorld();
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const authError = useAuthStore((state) => state.error);
  const signingIn = useAuthStore((state) => state.signingIn);
  const signIn = useAuthStore((state) => state.signIn);
  const signOut = useAuthStore((state) => state.signOut);
  const verify = useAuthStore((state) => state.verify);
  const adoptWorld = useGameStore((state) => state.adoptWorld);
  const showToast = useGameStore((state) => state.showToast);
  const [entries, setEntries] = useState<CloudSaveSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [busySlot, setBusySlot] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const configured = firebaseConfigured();
  const signedIn = status === 'signed-in' && !!user;

  const refresh = useCallback(async () => {
    if (!user) {
      setEntries([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { listCloudSaves } = await import('../../services/cloudSaves');
      setEntries(await listCloudSaves(user));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '클라우드 목록을 읽지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (configured) void verify();
  }, [configured, verify]);

  useEffect(() => {
    if (signedIn) void refresh();
    else setEntries([]);
  }, [signedIn, refresh]);

  const entryMap = new Map(entries.map((entry) => [entry.slot, entry]));

  async function saveToCloud(slot: SaveSlotId) {
    if (!user) {
      showToast('Google 로그인이 필요합니다.', 'error');
      return;
    }
    setBusySlot(slot);
    try {
      const { uploadCloudSave } = await import('../../services/cloudSaves');
      const result = await uploadCloudSave(user, slot, world);
      if (!result.ok) {
        showToast(result.error ?? '클라우드 저장에 실패했습니다.', 'error');
        return;
      }
      showToast('클라우드에 저장했습니다.', 'success');
      await refresh();
    } finally {
      setBusySlot(null);
    }
  }

  async function loadFromCloud(slot: string) {
    setBusySlot(slot);
    try {
      const { downloadCloudSave } = await import('../../services/cloudSaves');
      const result = await downloadCloudSave(slot);
      if (!result.ok) {
        showToast(result.error, 'error');
        return;
      }
      adoptWorld(result.world);
      showToast('클라우드 세이브를 불러왔습니다.', 'success');
    } finally {
      setBusySlot(null);
    }
  }

  async function removeFromCloud(slot: string) {
    setBusySlot(slot);
    try {
      const { deleteCloudSave } = await import('../../services/cloudSaves');
      const result = await deleteCloudSave(slot);
      if (!result.ok) {
        showToast(result.error ?? '클라우드 세이브를 삭제하지 못했습니다.', 'error');
        return;
      }
      showToast('클라우드 세이브를 삭제했습니다.', 'info');
      await refresh();
    } finally {
      setBusySlot(null);
    }
  }

  return (
    <Panel
      title="클라우드 세이브"
      subtitle="Google 계정으로 저장하고 다른 PC나 브라우저에서 이어서 플레이합니다."
      actions={
        <>
          {configured && <Badge tone={signedIn ? 'positive' : 'muted'}>{signedIn ? '연결됨' : '로그인 필요'}</Badge>}
          {signedIn && (
            <Button size="sm" variant="ghost" onClick={() => void refresh()} disabled={loading}>
              {loading ? '새로고침 중…' : '새로고침'}
            </Button>
          )}
        </>
      }
    >
      {!configured ? (
        <div className="space-y-3">
          <InfoNote tone="warning">
            Firebase 설정이 없어 클라우드 기능이 꺼져 있습니다. 로컬 저장과 불러오기는 그대로 동작합니다.
          </InfoNote>
          <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3 text-[11px] leading-relaxed text-slate-400">
            <div className="mb-1 text-xs font-medium text-slate-200">설정 방법 (코드 수정이나 다시 빌드가 필요 없습니다)</div>
            <ol className="list-decimal space-y-1 pl-4">
              <li>
                Firebase 콘솔에서 프로젝트를 만들고 웹 앱을 추가합니다.{' '}
                <a className="text-cyan-300 underline" href="https://console.firebase.google.com/" target="_blank" rel="noreferrer">
                  콘솔 열기
                </a>
              </li>
              <li>Authentication에서 Google 공급자를 사용 설정하고, 승인된 도메인에 이 사이트 주소를 추가합니다.</li>
              <li>
                저장소의 <code className="text-slate-300">public/firebase-config.js</code>를 열고 값을 채웁니다. 빌드된{' '}
                <code className="text-slate-300">site/firebase-config.js</code>도 같은 내용으로 고칩니다.
              </li>
              <li>Firestore를 만들고 저장소의 firestore.rules 규칙을 게시합니다.</li>
              <li>사이트를 새로고침하면 이 패널과 헤더에 Google 로그인 버튼이 나타납니다.</li>
            </ol>
            <div className="mt-2 grid gap-1 sm:grid-cols-2">
              {FIREBASE_CONFIG_FIELDS.map((name) => (
                <code key={name} className="rounded bg-ink-950/60 px-1.5 py-0.5 text-[10px] text-slate-400">
                  {name}
                </code>
              ))}
            </div>
          </div>
        </div>
      ) : status === 'loading' && !user ? (
        <Empty title="로그인 상태를 확인하는 중입니다" />
      ) : !signedIn ? (
        <div className="space-y-3">
          <InfoNote>Google 계정으로 로그인하면 클라우드에 세이브를 저장하고 다른 기기에서 불러올 수 있습니다.</InfoNote>
          {authError && <InfoNote tone="negative">{authError}</InfoNote>}
          <Button disabled={signingIn} onClick={() => void signIn()}>
            <span className="font-bold text-[#4285F4]">G</span>
            {signingIn ? '로그인 중…' : 'Google로 로그인'}
          </Button>
          {window.corporateEmpire && (
            <div className="text-[11px] text-slate-500">데스크톱 앱은 파일에서 실행되어 Google 팝업 로그인이 제한됩니다. 웹 버전에서 로그인하세요.</div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2">
            <div className="flex items-center gap-2">
              {user.photoUrl ? (
                <img src={user.photoUrl} alt="" className="h-7 w-7 rounded-full border border-white/10" referrerPolicy="no-referrer" />
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-cyan-500/20 text-xs font-semibold text-cyan-200">
                  {user.name.slice(0, 1)}
                </span>
              )}
              <div>
                <div className="text-xs font-medium text-slate-200">{user.name}</div>
                <div className="text-[10px] text-slate-500">{user.email}</div>
              </div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => void signOut()}>
              로그아웃
            </Button>
          </div>

          <div className="space-y-2">
            {SAVE_SLOTS.map((slot) => {
              const entry = entryMap.get(slot.id);
              const busy = busySlot === slot.id;
              return (
                <div key={slot.id} className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                        {slot.label}
                        {entry && <Badge tone="accent">클라우드</Badge>}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        {entry
                          ? `${entry.companyName} · ${formatDate(entry.day)} · ${moneyShort(entry.netWorth)}원 · ${(entry.sizeBytes / 1024).toFixed(0)}KB`
                          : '클라우드에 없음'}
                      </div>
                      {entry && <div className="text-[10px] text-slate-600">{new Date(entry.savedAt).toLocaleString('ko-KR')}</div>}
                    </div>
                    <div className="flex flex-wrap justify-end gap-1">
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => void saveToCloud(slot.id)}>
                        {busy ? '처리 중…' : '클라우드 저장'}
                      </Button>
                      <Button size="sm" variant="secondary" disabled={!entry || busy} onClick={() => void loadFromCloud(slot.id)}>
                        불러오기
                      </Button>
                      <ConfirmButton size="sm" disabled={!entry || busy} onConfirm={() => void removeFromCloud(slot.id)}>
                        삭제
                      </ConfirmButton>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {error && <InfoNote tone="negative">{error}</InfoNote>}
          <KeyValue label="Firebase 프로젝트" value={firebaseProjectId()} />
          <InfoNote tone="muted">
            클라우드 세이브는 Google 계정마다 따로 보관됩니다. 로컬 세이브와 별개이며, 불러오면 현재 진행 상황을 덮어씁니다.
          </InfoNote>
        </div>
      )}
    </Panel>
  );
}

export default CloudSavesPanel;
