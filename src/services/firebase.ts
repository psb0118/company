import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

export interface FirebaseConfigValues {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

/**
 * Firebase 웹 설정은 `public/firebase-config.js`가 `window`에 넣습니다.
 * 빌드 환경 변수를 쓰지 않으므로 번들을 다시 만들지 않고도 값을 바꿀 수 있습니다.
 */
export function getFirebaseConfig(): FirebaseConfigValues {
  const raw = typeof window !== 'undefined' ? window.CORPORATE_EMPIRE_FIREBASE_CONFIG : undefined;
  return {
    apiKey: String(raw?.apiKey ?? '').trim(),
    authDomain: String(raw?.authDomain ?? '').trim(),
    projectId: String(raw?.projectId ?? '').trim(),
    storageBucket: String(raw?.storageBucket ?? '').trim(),
    messagingSenderId: String(raw?.messagingSenderId ?? '').trim(),
    appId: String(raw?.appId ?? '').trim(),
  };
}

/** True when every required value of the Firebase web config is present. */
export function firebaseConfigured(): boolean {
  const config = getFirebaseConfig();
  return Boolean(config.apiKey) && Boolean(config.authDomain) && Boolean(config.projectId) && Boolean(config.appId);
}

export function firebaseProjectId(): string {
  return getFirebaseConfig().projectId;
}

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let servicesPromise: Promise<FirebaseServices | null> | null = null;

/**
 * Firebase SDK는 처음 호출할 때 동적으로 불러옵니다.
 * 로그인이나 클라우드 화면을 열기 전에는 SDK 코드가 내려받아지지 않습니다.
 */
export function firebaseServices(): Promise<FirebaseServices | null> {
  if (!servicesPromise) servicesPromise = initFirebase();
  return servicesPromise;
}

async function initFirebase(): Promise<FirebaseServices | null> {
  const config = getFirebaseConfig();
  if (!firebaseConfigured()) return null;
  try {
    const [{ initializeApp }, { getAuth }, { getFirestore }] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
    ]);
    const app = initializeApp(config);
    return { app, auth: getAuth(app), db: getFirestore(app) };
  } catch (error) {
    console.error('[CORPORATE EMPIRE] Firebase를 불러오지 못했습니다.', error);
    servicesPromise = null;
    return null;
  }
}

export const FIREBASE_CONFIG_FIELDS = [
  'apiKey',
  'authDomain',
  'projectId',
  'storageBucket',
  'messagingSenderId',
  'appId',
] as const;
