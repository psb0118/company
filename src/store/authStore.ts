import { create } from 'zustand';
import { firebaseConfigured } from '../services/firebase';
import { hasPendingRedirect } from '../services/authRedirect';

export type AuthStatus = 'disabled' | 'loading' | 'signed-out' | 'signed-in';

export interface AuthUser {
  uid: string;
  name: string;
  email: string;
  photoUrl: string | null;
}

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  error: string | null;
  signingIn: boolean;
  initialized: boolean;
  init: () => void;
  completeRedirect: () => Promise<void>;
  verify: () => Promise<void>;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

const CACHE_KEY = 'corporate-empire:auth-profile';

function isAuthUser(value: unknown): value is AuthUser {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AuthUser>;
  return typeof candidate.uid === 'string' && candidate.uid.length > 0 && typeof candidate.name === 'string';
}

/** Last known profile, shown in the header before the Firebase SDK loads. */
export function readCachedAuthUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isAuthUser(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function cacheAuthUser(user: AuthUser | null): void {
  try {
    if (user) localStorage.setItem(CACHE_KEY, JSON.stringify(user));
    else localStorage.removeItem(CACHE_KEY);
  } catch {
    // The cache only affects the header; ignore storage errors.
  }
}

const cached = readCachedAuthUser();

export const useAuthStore = create<AuthState>((set, get) => ({
  status: firebaseConfigured() ? (cached ? 'signed-in' : 'signed-out') : 'disabled',
  user: cached,
  error: null,
  signingIn: false,
  initialized: false,

  init: () => {
    if (get().initialized) return;
    if (!firebaseConfigured()) {
      set({ status: 'disabled', user: null, initialized: true });
      return;
    }
    const user = readCachedAuthUser();
    set({ user, status: user ? 'signed-in' : 'signed-out', initialized: true });
    // Only a pending redirect loads Firebase here; normal page loads stay lazy.
    if (hasPendingRedirect()) void get().completeRedirect();
  },

  /** Finishes a Google redirect sign-in after the page returns from Google. */
  completeRedirect: async () => {
    if (!firebaseConfigured()) {
      set({ status: 'disabled', user: null });
      return;
    }
    set({ signingIn: true, error: null });
    try {
      const { completeGoogleRedirectSignIn } = await import('../services/firebaseAuth');
      const result = await completeGoogleRedirectSignIn();
      if (!result.ok) {
        set({ error: result.error, status: get().user ? 'signed-in' : 'signed-out' });
        return;
      }
      if (result.user) {
        cacheAuthUser(result.user);
        set({ user: result.user, status: 'signed-in', error: null });
        return;
      }
      set({ status: get().user ? 'signed-in' : 'signed-out' });
    } catch (error) {
      const message = error instanceof Error ? error.message : '로그인 상태를 확인하지 못했습니다.';
      set({ error: message, status: get().user ? 'signed-in' : 'signed-out' });
    } finally {
      set({ signingIn: false });
    }
  },

  /** Checks the real session. This is the first call that loads the Firebase SDK. */
  verify: async () => {
    if (!firebaseConfigured()) {
      set({ status: 'disabled', user: null });
      return;
    }
    set({ status: 'loading' });
    try {
      const { readGoogleSession } = await import('../services/firebaseAuth');
      const result = await readGoogleSession();
      if (!result.ok) {
        set({ status: result.user ? 'signed-in' : 'signed-out', user: result.user, error: result.error ?? null });
        return;
      }
      cacheAuthUser(result.user);
      set({ status: result.user ? 'signed-in' : 'signed-out', user: result.user, error: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : '로그인 상태를 확인하지 못했습니다.';
      set({ status: get().user ? 'signed-in' : 'signed-out', error: message });
    }
  },

  signIn: async () => {
    if (!firebaseConfigured()) {
      set({ status: 'disabled', error: '클라우드 설정이 없습니다. firebase-config.js 값을 확인하세요.' });
      return;
    }
    if (typeof window !== 'undefined' && window.corporateEmpire) {
      set({ error: 'Google 로그인은 브라우저(웹) 버전에서 사용할 수 있습니다.' });
      return;
    }
    set({ signingIn: true, error: null });
    try {
      const { startGoogleSignIn } = await import('../services/firebaseAuth');
      const result = await startGoogleSignIn();
      if (!result.ok) {
        set({ error: result.error });
        return;
      }
      if ('redirecting' in result) return;
      cacheAuthUser(result.user);
      set({ user: result.user, status: 'signed-in', error: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : '로그인에 실패했습니다.';
      set({ error: message });
    } finally {
      set({ signingIn: false });
    }
  },

  signOut: async () => {
    try {
      const { endGoogleSession } = await import('../services/firebaseAuth');
      await endGoogleSession();
    } catch {
      // The local session is cleared even when the network call fails.
    }
    cacheAuthUser(null);
    set({ user: null, status: 'signed-out', error: null });
  },
}));
