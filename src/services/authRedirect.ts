/**
 * Marker for a Google sign-in that moved to a full-page redirect.
 * This module has no Firebase imports, so the SDK still loads lazily.
 */
const REDIRECT_PENDING_KEY = 'corporate-empire:auth-redirect';

function redirectStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function markRedirectPending(): void {
  try {
    redirectStorage()?.setItem(REDIRECT_PENDING_KEY, '1');
  } catch {
    // Redirect result handling still works when storage is unavailable.
  }
}

export function hasPendingRedirect(): boolean {
  try {
    return redirectStorage()?.getItem(REDIRECT_PENDING_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearRedirectPending(): void {
  try {
    redirectStorage()?.removeItem(REDIRECT_PENDING_KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

export interface BrowserHints {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
}

/**
 * iOS Safari blocks or loses popup windows in several situations.
 * On those devices the full-page redirect is the reliable sign-in path.
 */
export function isIosSafariBrowser(hints?: BrowserHints): boolean {
  if (!hints) {
    if (typeof navigator === 'undefined') return false;
    hints = {
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      maxTouchPoints: navigator.maxTouchPoints ?? 0,
    };
  }
  const ua = hints.userAgent;
  const iPadDesktopMode = hints.platform === 'MacIntel' && hints.maxTouchPoints > 1;
  const iosDevice = /iPad|iPhone|iPod/i.test(ua) || iPadDesktopMode;
  if (!iosDevice) return false;
  // Chrome, Firefox, Edge and Opera on iOS still use WebKit but set their own token.
  const otherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//i.test(ua);
  return !otherBrowser;
}
