import type { IndividualGameReviewReport as Report } from "./chessIndividualGameReview";

// A single full game with variations can be over 100 KB. If the shared
// localStorage quota is exhausted, keep a bounded cache separate from the
// player's games so pruning reviews never removes imported games or drills.
const storeName = "completed";
const limit = 80;
const recent = new Map<string, Report>();

function openCache(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("colourfour-chess-review-cache", 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(storeName, { keyPath: "cacheKey" });
      store.createIndex("byDate", "completedAt");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function recentReview(key: string): Report | undefined {
  return recent.get(key);
}

export async function backupReview(report: Report) {
  if (report.incomplete || report.gameUrl.startsWith("#")) return;
  recent.delete(report.cacheKey);
  recent.set(report.cacheKey, report);
  if (recent.size > 12) recent.delete(recent.keys().next().value!);
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openCache();
    try {
      const store = db.transaction(storeName, "readwrite").objectStore(storeName);
      store.put(report);
      const keys = store.index("byDate").getAllKeys();
      keys.onsuccess = () => {
        for (const key of keys.result.slice(0, -limit)) store.delete(key);
      };
    } finally {
      db.close();
    }
  } catch {
    // Private browsing or a full disk can still leave the memory cache usable.
  }
}

export async function restoreReview(key: string): Promise<Report | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const db = await openCache();
    try {
      return await new Promise<Report | null>((resolve) => {
        const request = db.transaction(storeName).objectStore(storeName).get(key);
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => resolve(null);
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}
