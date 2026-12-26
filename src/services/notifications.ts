/**
 * ScribePad Notification Service (Web + Capacitor Android/iOS)
 *
 * Handles permission requests, daily thought reminder scheduling,
 * and instant test notifications cleanly across web and APK builds.
 */

export type NotifPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

const DAILY_REMINDER_ID = 7001;

function getNativeLocalNotifications(): any | null {
  try {
    const cap = (window as any)?.Capacitor;
    if (cap?.isNativePlatform?.() && cap?.Plugins?.LocalNotifications) {
      return cap.Plugins.LocalNotifications;
    }
  } catch {
    // not running in native Capacitor runtime
  }
  return null;
}

export function getNotificationPermissionStatus(): NotifPermissionState {
  if (getNativeLocalNotifications()) {
    return 'default';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as NotifPermissionState;
}

export async function requestNotificationPermission(): Promise<{
  granted: boolean;
  message: string;
}> {
  const native = getNativeLocalNotifications();
  if (native) {
    try {
      const res = await native.requestPermissions();
      const granted = res?.display === 'granted';
      return {
        granted,
        message: granted
          ? 'Daily reminder notifications enabled.'
          : 'Notification permission denied. You can enable it in device Settings.',
      };
    } catch {
      return {
        granted: false,
        message: 'Could not request notification permission.',
      };
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      granted: false,
      message: 'Notifications are not supported in this browser.',
    };
  }

  try {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      return {
        granted: true,
        message: 'Notifications enabled for ScribePad.',
      };
    }
    return {
      granted: false,
      message: 'Notifications blocked. Allow them in browser settings to receive reminders.',
    };
  } catch {
    return {
      granted: false,
      message: 'Could not enable notifications.',
    };
  }
}

export async function scheduleDailyThoughtReminder(
  timeHHMM: string,
  enabled: boolean
): Promise<void> {
  const native = getNativeLocalNotifications();
  if (!native) return;

  try {
    await native.cancel({ notifications: [{ id: DAILY_REMINDER_ID }] });
  } catch {
    // ignore if nothing scheduled
  }

  if (!enabled) return;

  const [hhStr, mmStr] = (timeHHMM || '07:00').split(':');
  const hour = Math.min(23, Math.max(0, parseInt(hhStr || '7', 10)));
  const minute = Math.min(59, Math.max(0, parseInt(mmStr || '0', 10)));

  try {
    await native.schedule({
      notifications: [
        {
          id: DAILY_REMINDER_ID,
          title: 'Daily Thought is ready',
          body: "Open ScribePad to read today's reflection and capture your notes.",
          schedule: {
            on: { hour, minute },
            repeats: true,
            allowWhileIdle: true,
          },
          smallIcon: 'ic_stat_scribepad',
          iconColor: '#FBC341',
        },
      ],
    });
  } catch {
    // ignore scheduling errors
  }
}

export async function sendTestNotification(): Promise<{ sent: boolean; message: string }> {
  const native = getNativeLocalNotifications();
  if (native) {
    try {
      const check = await native.checkPermissions();
      if (check?.display !== 'granted') {
        const req = await native.requestPermissions();
        if (req?.display !== 'granted') {
          return { sent: false, message: 'Please allow notifications first.' };
        }
      }
      await native.schedule({
        notifications: [
          {
            id: 7099,
            title: 'ScribePad Reminder',
            body: "Notifications are working! You're ready for Daily Thoughts.",
            schedule: { at: new Date(Date.now() + 800) },
            smallIcon: 'ic_stat_scribepad',
            iconColor: '#FBC341',
          },
        ],
      });
      return { sent: true, message: 'Test notification sent!' };
    } catch {
      return { sent: false, message: 'Could not send test notification.' };
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { sent: false, message: 'Notifications are not supported in this browser.' };
  }

  if (Notification.permission !== 'granted') {
    const req = await requestNotificationPermission();
    if (!req.granted) return { sent: false, message: req.message };
  }

  try {
    new Notification('ScribePad Reminder', {
      body: "Notifications are working! You're ready for Daily Thoughts.",
      icon: '/icon-192.png',
      badge: '/notif-badge.png',
    });
    return { sent: true, message: 'Test notification sent!' };
  } catch {
    return { sent: false, message: 'Browser blocked the test notification.' };
  }
}
