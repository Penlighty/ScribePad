import { SermonNote } from '@/types';

const STORAGE_DIR = 'ScribePad';
const STORAGE_FILE = `${STORAGE_DIR}/notes.json`;
const NOTES_KEY = 'scribepad_notes_v2';

export type StorageLocationStatus = 'device' | 'browser';

export interface DeviceStorageInfo {
  status: StorageLocationStatus;
  locationLabel: string;
  permissionGranted: boolean;
}

function getCapacitorFilesystem(): any | null {
  try {
    const cap = (window as any)?.Capacitor;
    if (cap?.isNativePlatform?.() && cap?.Plugins?.Filesystem) {
      return cap.Plugins.Filesystem;
    }
  } catch {
    // not in Capacitor native runtime
  }
  return null;
}

export function getDeviceStorageInfo(): DeviceStorageInfo {
  const fs = getCapacitorFilesystem();
  if (fs) {
    return {
      status: 'device',
      locationLabel: `Device storage (Documents/${STORAGE_DIR})`,
      permissionGranted: true,
    };
  }
  return {
    status: 'browser',
    locationLabel: 'Local device storage (offline ready)',
    permissionGranted: true,
  };
}

/**
 * Requests local file storage permission on native Android/iOS builds.
 * On web browsers, localStorage is already available with no prompt required.
 */
export async function requestDeviceStorageAccess(): Promise<{ granted: boolean; message: string }> {
  const fs = getCapacitorFilesystem();
  if (!fs) {
    return {
      granted: true,
      message: 'Notes are saved locally on this device.',
    };
  }

  try {
    if (typeof fs.requestPermissions === 'function') {
      const result = await fs.requestPermissions();
      const state = result?.publicStorage || result?.storage || 'granted';
      if (state === 'denied') {
        return {
          granted: false,
          message: 'Storage permission denied. Enable it in device Settings to save backups.',
        };
      }
    }
    return {
      granted: true,
      message: `Saving directly to Documents/${STORAGE_DIR}.`,
    };
  } catch {
    return {
      granted: false,
      message: 'Could not request device storage access.',
    };
  }
}

/**
 * Persists notes to native device filesystem (when available) AND localStorage cache.
 */
export async function persistNotesLocally(notes: SermonNote[]): Promise<void> {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  } catch {
    // ignore storage quota errors
  }

  const fs = getCapacitorFilesystem();
  if (!fs) return;

  try {
    await fs.writeFile({
      path: STORAGE_FILE,
      data: JSON.stringify({ app: 'ScribePad', version: 2, updatedAt: new Date().toISOString(), notes }, null, 2),
      directory: 'DOCUMENTS',
      encoding: 'utf8',
      recursive: true,
    });
  } catch {
    // Fallback already saved in localStorage
  }
}

/**
 * Reads notes from native device filesystem if present, returning null if unavailable.
 */
export async function loadNotesFromDevice(): Promise<SermonNote[] | null> {
  const fs = getCapacitorFilesystem();
  if (!fs) return null;

  try {
    const file = await fs.readFile({
      path: STORAGE_FILE,
      directory: 'DOCUMENTS',
      encoding: 'utf8',
    });
    const parsed = JSON.parse(file?.data || '{}');
    if (Array.isArray(parsed?.notes)) return parsed.notes;
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // File not yet created — caller falls back to localStorage/seed
  }
  return null;
}

/**
 * Imports notes from a user-selected JSON backup file.
 */
export async function importNotesFromFile(file: File): Promise<SermonNote[]> {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const incoming = Array.isArray(parsed) ? parsed : parsed?.notes;
  if (!Array.isArray(incoming)) {
    throw new Error('Invalid ScribePad backup file.');
  }
  return incoming as SermonNote[];
}
