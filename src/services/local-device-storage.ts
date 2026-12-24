import { AppSettings, SermonNote } from '@/types';

const STORAGE_DIR = 'ScribePad';
const STORAGE_FILE = `${STORAGE_DIR}/notes.json`;
const SETTINGS_FILE = `${STORAGE_DIR}/settings.json`;
const NOTES_KEY = 'scribepad_notes_v2';
const IDB_NAME = 'scribepad_fs_v1';
const IDB_STORE = 'handles';
const IDB_HANDLE_KEY = 'notes_file';

export type StorageLocationStatus = 'device' | 'web-file' | 'browser';

export interface DeviceStorageInfo {
  status: StorageLocationStatus;
  locationLabel: string;
  permissionGranted: boolean;
  supportsDirectFileAccess: boolean;
}

let cachedWebHandle: any | null = null;
let writeTimer: number | null = null;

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

export function isWebFileSystemSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as any).showSaveFilePicker === 'function';
}

function openHandleDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveWebHandle(handle: any): Promise<void> {
  cachedWebHandle = handle;
  const db = await openHandleDB();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, IDB_HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

async function getSavedWebHandle(): Promise<any | null> {
  if (cachedWebHandle) return cachedWebHandle;
  const db = await openHandleDB();
  if (!db) return null;
  try {
    const handle = await new Promise<any>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_HANDLE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    if (handle) cachedWebHandle = handle;
    return handle;
  } catch {
    return null;
  }
}

export function getDeviceStorageInfo(): DeviceStorageInfo {
  const fs = getCapacitorFilesystem();
  if (fs) {
    return {
      status: 'device',
      locationLabel: `Device storage (Documents/${STORAGE_DIR})`,
      permissionGranted: true,
      supportsDirectFileAccess: true,
    };
  }
  if (cachedWebHandle) {
    return {
      status: 'web-file',
      locationLabel: `Linked file: ${cachedWebHandle.name || 'scribepad-notes.json'}`,
      permissionGranted: true,
      supportsDirectFileAccess: true,
    };
  }
  if (isWebFileSystemSupported()) {
    return {
      status: 'browser',
      locationLabel: 'Browser storage (tap Grant Access to link a local file)',
      permissionGranted: false,
      supportsDirectFileAccess: true,
    };
  }
  return {
    status: 'browser',
    locationLabel: 'Local device storage (offline ready)',
    permissionGranted: true,
    supportsDirectFileAccess: false,
  };
}

/**
 * Requests local file access permission:
 * - On Android/iOS APK: uses Capacitor Filesystem.requestPermissions().
 * - On Web (Chrome/Edge): uses File System Access API to link a local JSON file with read/write permission.
 */
export async function requestDeviceStorageAccess(
  notesToSync?: SermonNote[]
): Promise<{ granted: boolean; message: string }> {
  const fs = getCapacitorFilesystem();
  if (fs) {
    try {
      if (typeof fs.requestPermissions === 'function') {
        const result = await fs.requestPermissions();
        const state = result?.publicStorage || result?.storage || 'granted';
        if (state === 'denied') {
          return {
            granted: false,
            message: 'Storage permission denied. Enable it in device Settings to save locally.',
          };
        }
      }
      if (notesToSync) {
        await writeToCapacitor(fs, notesToSync);
      }
      return {
        granted: true,
        message: `File access granted. Saving directly to Documents/${STORAGE_DIR}.`,
      };
    } catch {
      return {
        granted: false,
        message: 'Could not request device storage access.',
      };
    }
  }

  // Web File System Access API
  if (isWebFileSystemSupported()) {
    try {
      let handle = await getSavedWebHandle();
      if (handle && typeof handle.requestPermission === 'function') {
        const perm = await handle.requestPermission({ mode: 'readwrite' });
        if (perm === 'granted') {
          if (notesToSync) await writeToWebHandle(handle, notesToSync);
          return {
            granted: true,
            message: `Access granted to ${handle.name || 'scribepad-notes.json'}.`,
          };
        }
      }

      handle = await (window as any).showSaveFilePicker({
        suggestedName: 'scribepad-notes.json',
        types: [
          {
            description: 'ScribePad Notes Backup (JSON)',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      await saveWebHandle(handle);
      if (notesToSync) await writeToWebHandle(handle, notesToSync);
      return {
        granted: true,
        message: `Linked ${handle.name || 'scribepad-notes.json'} for local auto-save.`,
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return {
          granted: false,
          message: 'File access cancelled. Notes remain saved in offline browser storage.',
        };
      }
      return {
        granted: false,
        message: 'Could not open local file picker. Using offline browser storage.',
      };
    }
  }

  return {
    granted: true,
    message: 'Direct file picker is not supported in this browser. Notes are saved offline locally.',
  };
}

function serializeNotesPayload(notes: SermonNote[]): string {
  return JSON.stringify(
    { app: 'ScribePad', version: 2, updatedAt: new Date().toISOString(), notes },
    null,
    2
  );
}

async function writeToCapacitor(fs: any, notes: SermonNote[]): Promise<void> {
  try {
    await fs.writeFile({
      path: STORAGE_FILE,
      data: serializeNotesPayload(notes),
      directory: 'DOCUMENTS',
      encoding: 'utf8',
      recursive: true,
    });
  } catch {
    // Fallback already saved in localStorage
  }
}

async function writeToWebHandle(handle: any, notes: SermonNote[]): Promise<void> {
  try {
    if (typeof handle.queryPermission === 'function') {
      const perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') return;
    }
    const writable = await handle.createWritable();
    await writable.write(serializeNotesPayload(notes));
    await writable.close();
  } catch {
    // Ignore transient file errors
  }
}

/**
 * Persists notes immediately to localStorage and debounces disk/file writes
 * so rapid typing stays fast and responsive.
 */
export function persistNotesLocally(notes: SermonNote[]): void {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  } catch {
    // ignore storage quota errors
  }

  if (writeTimer) window.clearTimeout(writeTimer);
  writeTimer = window.setTimeout(async () => {
    const fs = getCapacitorFilesystem();
    if (fs) {
      await writeToCapacitor(fs, notes);
      return;
    }
    const handle = await getSavedWebHandle();
    if (handle) {
      await writeToWebHandle(handle, notes);
    }
  }, 350);
}

/**
 * Reads notes from native device filesystem OR previously granted web file handle.
 */
export async function loadNotesFromDevice(): Promise<SermonNote[] | null> {
  const fs = getCapacitorFilesystem();
  if (fs) {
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
      // File not yet created
    }
    return null;
  }

  const handle = await getSavedWebHandle();
  if (handle && typeof handle.queryPermission === 'function') {
    try {
      const perm = await handle.queryPermission({ mode: 'read' });
      if (perm === 'granted') {
        const file = await handle.getFile();
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed?.notes)) return parsed.notes;
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore read errors
    }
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

let settingsWriteTimer: number | null = null;

/**
 * Persists user settings to Documents/ScribePad/settings.json on Android
 * so preferences survive app updates and reinstalls.
 */
export function persistSettingsLocally(settings: AppSettings): void {
  if (settingsWriteTimer) window.clearTimeout(settingsWriteTimer);
  settingsWriteTimer = window.setTimeout(async () => {
    const fs = getCapacitorFilesystem();
    if (!fs) return;
    try {
      await fs.writeFile({
        path: SETTINGS_FILE,
        data: JSON.stringify(
          { app: 'ScribePad', version: 1, updatedAt: new Date().toISOString(), settings },
          null,
          2
        ),
        directory: 'DOCUMENTS',
        encoding: 'utf8',
        recursive: true,
      });
    } catch {
      // Fallback already saved in localStorage
    }
  }, 300);
}

/**
 * Loads persisted settings from Documents/ScribePad/settings.json on Android.
 */
export async function loadSettingsFromDevice(): Promise<Partial<AppSettings> | null> {
  const fs = getCapacitorFilesystem();
  if (!fs) return null;
  try {
    const file = await fs.readFile({
      path: SETTINGS_FILE,
      directory: 'DOCUMENTS',
      encoding: 'utf8',
    });
    const parsed = JSON.parse(file?.data || '{}');
    if (parsed?.settings && typeof parsed.settings === 'object') {
      return parsed.settings as Partial<AppSettings>;
    }
    if (parsed && typeof parsed === 'object') {
      return parsed as Partial<AppSettings>;
    }
  } catch {
    // File not yet created
  }
  return null;
}
