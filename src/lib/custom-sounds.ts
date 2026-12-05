// User-chosen sound files live only in this browser's IndexedDB. They are never uploaded,
// bundled into the app, or written to the repository.
export type SoundSlot = "shot" | "kill";

export const MAX_SOUND_BYTES = 5 * 1024 * 1024;

export interface StoredSound {
  data: ArrayBuffer;
  name: string;
}

/** Returns an error message, or null when the file is acceptable. */
export function validateSoundFile(f: { type: string; size: number }): string | null {
  if (!f.type.startsWith("audio/")) return "Choose an audio file (mp3, wav, ogg…).";
  if (f.size === 0) return "That file is empty.";
  if (f.size > MAX_SOUND_BYTES)
    return `File is too large (max ${MAX_SOUND_BYTES / 1024 / 1024} MB).`;
  return null;
}

const DB_NAME = "kryntiq-sounds";
const STORE = "sounds";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined")
      return reject(new Error("Local storage is unavailable in this browser."));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open sound storage."));
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("Sound storage failed."));
    });
  } finally {
    db.close();
  }
}

export async function saveSound(slot: SoundSlot, file: File): Promise<void> {
  const problem = validateSoundFile(file);
  if (problem) throw new Error(problem);
  const record: StoredSound = { data: await file.arrayBuffer(), name: file.name };
  await run("readwrite", (s) => s.put(record, slot));
}

export async function loadSound(slot: SoundSlot): Promise<StoredSound | null> {
  try {
    return ((await run("readonly", (s) => s.get(slot))) as StoredSound | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function removeSound(slot: SoundSlot): Promise<void> {
  try {
    await run("readwrite", (s) => s.delete(slot));
  } catch {
    /* nothing stored */
  }
}
