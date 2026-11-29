// Persists problem threads (including File attachments) in IndexedDB, with a metadata-only localStorage fallback.
const DB_NAME = 'math-tutor';
const STORE_NAME = 'state';
const RECORD_KEY = 'threads';

function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

export async function loadSavedThreads<T>(fallbackKey: string): Promise<{ activeId?: unknown; threads?: unknown } | null> {
    try {
        const db = await openDb();
        const result = await new Promise<{ activeId?: unknown; threads?: unknown } | undefined>((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
            req.onsuccess = () => resolve(req.result as { activeId?: unknown; threads?: unknown } | undefined);
            req.onerror = () => reject(req.error);
        });
        db.close();
        if (result && Array.isArray(result.threads)) return result;
    } catch { /* fall back to localStorage */ }
    try {
        const raw = localStorage.getItem(fallbackKey);
        return raw ? (JSON.parse(raw) as { activeId?: unknown; threads?: unknown }) : null;
    } catch {
        return null;
    }
}

export async function saveStoredThreads<T extends { photo: File | null; draftPhoto: File | null }>(
    data: { activeId: number; threads: T[] },
    fallbackKey: string,
): Promise<void> {
    try {
        const db = await openDb();
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).put(data, RECORD_KEY);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
        db.close();
    } catch { /* ignore unavailable IndexedDB */ }
    try {
        const metadataOnly = data.threads.map(({ photo: _p, draftPhoto: _dp, ...rest }) => rest);
        localStorage.setItem(fallbackKey, JSON.stringify({ activeId: data.activeId, threads: metadataOnly }));
    } catch { /* ignore storage quota or unavailable localStorage */ }
}
