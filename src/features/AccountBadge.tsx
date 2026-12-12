import { useEffect, useRef } from 'react';
import { useAuthStore } from '../store/authStore';
import { useGameStore } from '../store/gameStore';
import { firebaseConfigured } from '../services/firebase';
import { Button } from './ui';

export function AccountBadge({ compact = false }: { compact?: boolean }) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const signingIn = useAuthStore((state) => state.signingIn);
  const error = useAuthStore((state) => state.error);
  const signIn = useAuthStore((state) => state.signIn);
  const signOut = useAuthStore((state) => state.signOut);
  const showToast = useGameStore((state) => state.showToast);
  const go = useGameStore((state) => state.go);
  const seenError = useRef<string | null>(null);

  useEffect(() => {
    if (error && error !== seenError.current) {
      seenError.current = error;
      showToast(error, 'error');
    }
  }, [error, showToast]);

  if (status === 'disabled' || !firebaseConfigured) {
    return (
      <Button
        size="sm"
        variant="secondary"
        title="Firebase 설정이 필요합니다"
        onClick={() => {
          go('settings');
          showToast('Firebase 설정이 없습니다. 설정 화면의 클라우드 세이브 안내를 확인하세요.', 'info');
        }}
      >
        ☁ 클라우드 설정
      </Button>
    );
  }

  if (status === 'loading') {
    return <span className="text-[11px] text-slate-500">로그인 확인 중…</span>;
  }

  if (status === 'signed-in' && user) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-white/5 bg-white/[0.02] px-2 py-1">
        {user.photoUrl ? (
          <img src={user.photoUrl} alt="" className="h-6 w-6 rounded-full border border-white/10" referrerPolicy="no-referrer" />
        ) : (
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-cyan-500/20 text-[11px] font-semibold text-cyan-200">
            {user.name.slice(0, 1)}
          </span>
        )}
        {!compact && (
          <span className="max-w-[120px] truncate text-[11px] font-medium text-slate-200" title={user.email}>
            {user.name}
          </span>
        )}
        <button onClick={() => void signOut()} className="text-[10px] text-slate-500 hover:text-rose-300" title="로그아웃">
          로그아웃
        </button>
      </div>
    );
  }

  return (
    <Button size="sm" variant="secondary" disabled={signingIn} onClick={() => void signIn()}>
      <span className="font-bold text-[#4285F4]">G</span>
      {signingIn ? '로그인 중…' : 'Google 로그인'}
    </Button>
  );
}
