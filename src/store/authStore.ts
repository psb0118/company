import { create } from 'zustand';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut, type User } from 'firebase/auth';
import { firebaseConfigured, firebaseServices } from '../services/firebase';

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
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

let unsubscribe: (() => void) | null = null;

function toAuthUser(user: User): AuthUser {
  return {
    uid: user.uid,
    name: user.displayName ?? user.email ?? 'Google 사용자',
    email: user.email ?? '',
    photoUrl: user.photoURL,
  };
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: firebaseConfigured ? 'loading' : 'disabled',
  user: null,
  error: null,
  signingIn: false,
  initialized: false,

  init: () => {
    if (get().initialized) return;
    const services = firebaseServices();
    if (!services) {
      set({ status: 'disabled', initialized: true });
      return;
    }
    set({ initialized: true });
    unsubscribe = onAuthStateChanged(services.auth, (user) => {
      set({ user: user ? toAuthUser(user) : null, status: user ? 'signed-in' : 'signed-out', error: null });
    });
  },

  signIn: async () => {
    const services = firebaseServices();
    if (!services) {
      set({ status: 'disabled', error: 'Firebase 설정이 없습니다.' });
      return;
    }
    if (typeof window !== 'undefined' && window.corporateEmpire) {
      set({ error: 'Google 로그인은 브라우저(웹) 버전에서 사용할 수 있습니다.' });
      return;
    }
    set({ signingIn: true, error: null });
    try {
      await signInWithPopup(services.auth, new GoogleAuthProvider());
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
      const message =
        code === 'auth/popup-closed-by-user'
          ? '로그인 창을 닫았습니다.'
          : code === 'auth/unauthorized-domain'
            ? '이 도메인은 승인되지 않았습니다. Firebase 콘솔의 승인된 도메인에 추가하세요.'
            : code === 'auth/operation-not-allowed'
              ? 'Firebase 콘솔에서 Google 로그인 공급자를 사용 설정하세요.'
              : error instanceof Error
                ? error.message
                : '로그인에 실패했습니다.';
      set({ error: message });
    } finally {
      set({ signingIn: false });
    }
  },

  signOut: async () => {
    const services = firebaseServices();
    if (!services) return;
    await firebaseSignOut(services.auth);
    set({ user: null, status: 'signed-out', error: null });
  },
}));
