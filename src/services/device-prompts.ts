/**
 * Native device prompt helpers for Android draw-over overlay & home screen widget.
 * Gracefully provides clear guidance when running on web browsers.
 */

export function isNativeAndroid(): boolean {
  try {
    const cap = (window as any)?.Capacitor;
    return Boolean(cap?.isNativePlatform?.() && cap?.getPlatform?.() === 'android');
  } catch {
    return false;
  }
}

export async function requestDrawOverPermission(): Promise<{ ok: boolean; message: string }> {
  try {
    const bridge = (window as any)?.Capacitor?.Plugins?.ScribePadNative;
    if (bridge?.requestOverlayPermission) {
      await bridge.requestOverlayPermission();
      return {
        ok: true,
        message: 'Grant "Display over other apps" in Android Settings to use the floating quick-note tab.',
      };
    }
  } catch {
    // fall through to message
  }

  if (isNativeAndroid()) {
    return {
      ok: true,
      message: 'Enable "Display over other apps" for ScribePad in Android Settings.',
    };
  }
  return {
    ok: true,
    message: 'Floating quick-note overlay activates when installed as the Android APK.',
  };
}

export async function promptAddHomeScreenWidget(): Promise<{ ok: boolean; message: string }> {
  try {
    const bridge = (window as any)?.Capacitor?.Plugins?.ScribePadNative;
    if (bridge?.requestPinWidget) {
      const res = await bridge.requestPinWidget();
      if (res?.pinned) {
        return { ok: true, message: 'Widget prompt opened! Confirm to place it on your home screen.' };
      }
    }
  } catch {
    // fall through to guidance
  }

  if (isNativeAndroid()) {
    return {
      ok: true,
      message: 'Long-press your home screen → Widgets → ScribePad to add the Quick Note widget.',
    };
  }
  return {
    ok: true,
    message: 'On mobile, add ScribePad to your Home Screen or install the APK for the Quick Note widget.',
  };
}
