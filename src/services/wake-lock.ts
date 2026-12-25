/**
 * Keep Screen On / Wake Lock helper for distraction-free Bible reading.
 *
 * - On Android APK: uses native WindowManager FLAG_KEEP_SCREEN_ON (0 extra APK bloat, no permissions).
 * - On Web browsers: uses the standard Screen Wake Lock API (with automatic re-acquire on tab focus).
 */

let webWakeLock: any | null = null;
let wantScreenOn = false;
let visibilityBound = false;

function getNativeBridge(): any | null {
  try {
    const cap = (window as any)?.Capacitor;
    if (cap?.isNativePlatform?.() && cap?.Plugins?.ScribePadNative) {
      return cap.Plugins.ScribePadNative;
    }
  } catch {
    // web fallback
  }
  return null;
}

async function acquireWebWakeLock(): Promise<void> {
  try {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    if (document.visibilityState !== 'visible') return;
    if (webWakeLock && !webWakeLock.released) return;
    webWakeLock = await (navigator as any).wakeLock.request('screen');
    webWakeLock.addEventListener?.('release', () => {
      webWakeLock = null;
    });
  } catch {
    // Browser may reject wake lock (e.g., low battery saver mode)
  }
}

async function releaseWebWakeLock(): Promise<void> {
  try {
    if (webWakeLock) {
      const lock = webWakeLock;
      webWakeLock = null;
      await lock.release?.();
    }
  } catch {
    // ignore
  }
}

function handleVisibilityChange(): void {
  if (wantScreenOn && document.visibilityState === 'visible') {
    void acquireWebWakeLock();
  }
}

export async function setKeepScreenOn(enabled: boolean): Promise<void> {
  wantScreenOn = enabled;

  const bridge = getNativeBridge();
  if (bridge?.setKeepScreenOn) {
    try {
      await bridge.setKeepScreenOn({ enabled });
    } catch {
      // ignore
    }
    return;
  }

  if (typeof document !== 'undefined' && !visibilityBound) {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    visibilityBound = true;
  }

  if (enabled) {
    await acquireWebWakeLock();
  } else {
    await releaseWebWakeLock();
  }
}
