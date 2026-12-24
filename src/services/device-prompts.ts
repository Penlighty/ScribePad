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
      const res = await bridge.requestOverlayPermission();
      if (res?.granted) {
        await bridge.startBubbleService?.();
        return {
          ok: true,
          message: 'Floating quick-note bubble is now active on your screen!',
        };
      }
      return {
        ok: true,
        message: 'Grant "Display over other apps" — the floating bubble will appear automatically when you return.',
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

export async function stopDrawOverBubble(): Promise<void> {
  try {
    const bridge = (window as any)?.Capacitor?.Plugins?.ScribePadNative;
    await bridge?.stopBubbleService?.();
  } catch {
    // ignore on web
  }
}

export interface NativeDeviceStatus {
  overlayGranted: boolean;
  bubbleEnabled: boolean;
  widgetActive: boolean;
}

export async function getNativeDeviceStatus(): Promise<NativeDeviceStatus | null> {
  try {
    const bridge = (window as any)?.Capacitor?.Plugins?.ScribePadNative;
    if (bridge?.getNativeStatus) {
      const res = await bridge.getNativeStatus();
      return {
        overlayGranted: Boolean(res?.overlayGranted),
        bubbleEnabled: Boolean(res?.bubbleEnabled),
        widgetActive: Boolean(res?.widgetActive),
      };
    }
  } catch {
    // ignore on web
  }
  return null;
}

export async function promptAddHomeScreenWidget(): Promise<{ ok: boolean; message: string; pinned?: boolean }> {
  try {
    const bridge = (window as any)?.Capacitor?.Plugins?.ScribePadNative;
    if (bridge?.requestPinWidget) {
      const res = await bridge.requestPinWidget();
      if (res?.pinned) {
        return {
          ok: true,
          pinned: true,
          message: 'Widget prompt opened! Confirm to place the 3-slide ScribePad widget on your home screen.',
        };
      }
    }
  } catch {
    // fall through to guidance
  }

  if (isNativeAndroid()) {
    return {
      ok: true,
      pinned: false,
      message: 'Long-press your home screen → Widgets → ScribePad to add the Read Bible / Notes / Daily Thoughts widget.',
    };
  }
  return {
    ok: true,
    pinned: false,
    message: 'On mobile, add ScribePad to your Home Screen or install the APK for the 3-slide widget.',
  };
}
