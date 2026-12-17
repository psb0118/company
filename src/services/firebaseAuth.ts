import { GoogleAuthProvider, getRedirectResult, signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { firebaseServices, type FirebaseServices } from './firebase';
import { clearRedirectPending, isIosSafariBrowser, markRedirectPending } from './authRedirect';

export interface GoogleSession {
  uid: string;
  name: string;
  email: string;
  photoUrl: string | null;
}

export type GoogleSignInResult =
  | { ok: true; user: GoogleSession }
  | { ok: true; redirecting: true }
  | { ok: false; error: string };

export type GoogleRedirectResult = { ok: true; user: GoogleSession | null } | { ok: false; user: null; error: string };

export function toSession(user: User): GoogleSession {
  return {
    uid: user.uid,
    name: user.displayName ?? user.email ?? 'Google 사용자',
    email: user.email ?? '',
    photoUrl: user.photoURL,
  };
}

function errorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
}

function describeAuthError(error: unknown): string {
  const code = errorCode(error);
  if (code === 'auth/popup-closed-by-user') return '로그인 창을 닫았습니다.';
  if (code === 'auth/redirect-cancelled-by-user') return '로그인을 취소했습니다.';
  if (code === 'auth/unauthorized-domain') return '이 도메인은 승인되지 않았습니다. Firebase 콘솔의 승인된 도메인에 추가하세요.';
  if (code === 'auth/operation-not-allowed') return 'Firebase 콘솔에서 Google 로그인 공급자를 사용 설정하세요.';
  if (code === 'auth/popup-blocked') return '브라우저가 로그인 창을 막았습니다. 팝업을 허용하고 다시 시도하세요.';
  if (code === 'auth/web-storage-unsupported')
    return '브라우저 저장소가 막혀 로그인할 수 없습니다. 시크릿 모드를 끄고 다시 시도하세요.';
  if (code === 'auth/network-request-failed') return '네트워크에 연결할 수 없습니다. 잠시 후 다시 시도하세요.';
  return error instanceof Error ? error.message : '로그인에 실패했습니다.';
}

function shouldFallbackToRedirect(error: unknown): boolean {
  const code = errorCode(error);
  return code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment';
}

async function startRedirectSignIn(services: FirebaseServices): Promise<GoogleSignInResult> {
  markRedirectPending();
  try {
    await signInWithRedirect(services.auth, new GoogleAuthProvider());
    return { ok: true, redirecting: true };
  } catch (error) {
    clearRedirectPending();
    return { ok: false, error: describeAuthError(error) };
  }
}

export async function startGoogleSignIn(): Promise<GoogleSignInResult> {
  const services = await firebaseServices();
  if (!services) return { ok: false, error: '클라우드 설정이 없습니다. firebase-config.js 값을 확인하세요.' };
  if (isIosSafariBrowser()) return startRedirectSignIn(services);
  try {
    const credential = await signInWithPopup(services.auth, new GoogleAuthProvider());
    return { ok: true, user: toSession(credential.user) };
  } catch (error) {
    if (shouldFallbackToRedirect(error)) return startRedirectSignIn(services);
    return { ok: false, error: describeAuthError(error) };
  }
}

/**
 * Finishes a redirect sign-in after the browser comes back to the site.
 * Called only when the redirect marker exists, so the Firebase SDK stays lazy.
 */
export async function completeGoogleRedirectSignIn(): Promise<GoogleRedirectResult> {
  const services = await firebaseServices();
  if (!services) {
    clearRedirectPending();
    return { ok: false, user: null, error: '클라우드 설정이 없습니다.' };
  }
  try {
    const credential = await getRedirectResult(services.auth);
    const user = credential?.user ?? services.auth.currentUser;
    return { ok: true, user: user ? toSession(user) : null };
  } catch (error) {
    return { ok: false, user: null, error: describeAuthError(error) };
  } finally {
    clearRedirectPending();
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
