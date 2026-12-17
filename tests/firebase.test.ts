import { afterEach, describe, expect, it } from 'vitest';
import { firebaseConfigured, firebaseProjectId, firebaseServices, getFirebaseConfig } from '../src/services/firebase';

const globalScope = globalThis as unknown as { window?: unknown };

function setConfig(value: unknown): void {
  globalScope.window = { CORPORATE_EMPIRE_FIREBASE_CONFIG: value };
}

afterEach(() => {
  delete globalScope.window;
});

describe('runtime Firebase config', () => {
  it('stays disabled when the site config has empty values', async () => {
    setConfig({ apiKey: '', authDomain: '', projectId: '', appId: '' });
    expect(firebaseConfigured()).toBe(false);
    expect(await firebaseServices()).toBeNull();
  });

  it('stays disabled when the config script is missing', () => {
    expect(firebaseConfigured()).toBe(false);
    expect(getFirebaseConfig().projectId).toBe('');
  });

  it('needs every required field', () => {
    setConfig({
      apiKey: 'key',
      authDomain: 'demo.firebaseapp.com',
      projectId: 'demo',
      storageBucket: 'demo.appspot.com',
      messagingSenderId: '1',
      appId: '',
    });
    expect(firebaseConfigured()).toBe(false);
  });

  it('reads a complete config and trims spaces', () => {
    setConfig({
      apiKey: ' key ',
      authDomain: ' demo.firebaseapp.com ',
      projectId: ' demo ',
      storageBucket: 'demo.appspot.com',
      messagingSenderId: '1',
      appId: '1:1:web:1',
    });
    expect(firebaseConfigured()).toBe(true);
    expect(firebaseProjectId()).toBe('demo');
    expect(getFirebaseConfig().apiKey).toBe('key');
  });
});
