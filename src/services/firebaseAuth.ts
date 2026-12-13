import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { firebaseServices } from './firebase';

export interface GoogleSession {
  uid: string;
  name: string;
  email: string;
  photoUrl: string | null;
}

export function toSession(user: User): GoogleSession {
  return {
    uid: user.uid,
    name: user.displayName ?? user.email ?? 'Google 사용자',
    email: user.email ?? '',
    photoUrl: user.photoURL,
  };
}

function describeAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
  if (code === 'auth/popup-closed-by-user') return '로그인 창을 닫았습니다.';
  if (code === 'auth/unauthorized-domain') return '이 도메인은 승인되지 않았습니다. Firebase 콘솔의 승인된 도메인에 추가하세요.';
  if (code === 'auth/operation-not-allowed') return 'Firebase 콘솔에서 Google 로그인 공급자를 사용 설정하세요.';
  if (code === 'auth/popup-blocked') return '브라우저가 로그인 창을 막았습니다. 팝업을 허용하고 다시 시도하세요.';
  if (code === 'auth/network-request-failed') return '네트워크에 연결할 수 없습니다. 잠시 후 다시 시도하세요.';
  return error instanceof Error ? error.message : '로그인에 실패했습니다.';
}

export async function startGoogleSignIn(): Promise<{ ok: true; user: GoogleSession } | { ok: false; error: string }> {
  const services = await firebaseServices();
  if (!services) return { ok: false, error: '클라우드 설정이 없습니다. firebase-config.js 값을 확인하세요.' };
  try {
    const credential = await signInWithPopup(services.auth, new GoogleAuthProvider());
    return { ok: true, user: toSession(credential.user) };
  } catch (error) {
    return { ok: false, error: describeAuthError(error) };
  }
}

export async function endGoogleSession(): Promise<void> {
  const services = await firebaseServices();
  if (!services) return;
  await signOut(services.auth);
}

/** Reads the real session. Used when a cloud screen opens. */
export async function readGoogleSession(): Promise<{ ok: boolean; user: GoogleSession | null; error?: string }> {
  const services = await firebaseServices();
  if (!services) return { ok: false, user: null, error: '클라우드 설정이 없습니다.' };
  try {
    await services.auth.authStateReady();
    const user = services.auth.currentUser;
    return { ok: true, user: user ? toSession(user) : null };
  } catch (error) {
    return { ok: false, user: null, error: describeAuthError(error) };
  }
}
