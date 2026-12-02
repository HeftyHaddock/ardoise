import type { BoardFile, Calibration, LibraryFolder, SessionMeta } from "./types.ts";

const DB = "ardoise-v2";
const DB_VERSION = 2;
const STORE = "kv";
const SESSIONS_STORE = "sessions";
const CAL_KEY = "ardoise-v2-cal";

export type LibraryIndex = {
  folders: LibraryFolder[];
  sessions: SessionMeta[];
  currentSessionId: string | null;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      if (!db.objectStoreNames.contains(SESSIONS_STORE)) db.createObjectStore(SESSIONS_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadBoard(): Promise<BoardFile | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const q = tx.objectStore(STORE).get("board");
      q.onsuccess = () => resolve((q.result as BoardFile | undefined) ?? null);
      q.onerror = () => reject(q.error);
    });
  } catch {
    return null;
  }
}

export async function saveBoard(file: BoardFile): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(file, "board");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearBoard(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete("board");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadLibraryIndex(): Promise<LibraryIndex> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const q = tx.objectStore(STORE).get("library-index");
      q.onsuccess = () => {
        const res = q.result as LibraryIndex | undefined;
        resolve(res ?? { folders: [], sessions: [], currentSessionId: null });
      };
      q.onerror = () => reject(q.error);
    });
  } catch {
    return { folders: [], sessions: [], currentSessionId: null };
  }
}

export async function saveLibraryIndex(index: LibraryIndex): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(index, "library-index");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadSessionData(id: string): Promise<BoardFile | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(SESSIONS_STORE, "readonly");
      const q = tx.objectStore(SESSIONS_STORE).get(id);
      q.onsuccess = () => resolve((q.result as BoardFile | undefined) ?? null);
      q.onerror = () => reject(q.error);
    });
  } catch {
    return null;
  }
}

export async function saveSessionData(id: string, file: BoardFile): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SESSIONS_STORE, "readwrite");
    tx.objectStore(SESSIONS_STORE).put(file, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteSessionData(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SESSIONS_STORE, "readwrite");
    tx.objectStore(SESSIONS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function loadCalibration(): Calibration | null {
  try {
    const raw = localStorage.getItem(CAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Calibration;
    if (!parsed.samples || parsed.samples.length !== 9) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCalibration(cal: Calibration | null) {
  if (!cal) localStorage.removeItem(CAL_KEY);
  else localStorage.setItem(CAL_KEY, JSON.stringify(cal));
}

export function downloadSessionJson(file: BoardFile, filename = "seance-ardoise.ardoise.json") {
  const blob = new Blob([JSON.stringify(file)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function parseSessionJson(blob: File): Promise<BoardFile> {
  const text = await blob.text();
  const parsed = JSON.parse(text) as Partial<BoardFile>;
  if (!parsed || !Array.isArray(parsed.pages) || parsed.pages.length === 0) {
    throw new Error("Fichier de séance invalide.");
  }
  return parsed as BoardFile;
}

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatDateFr(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}
