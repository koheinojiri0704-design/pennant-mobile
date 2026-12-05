import type { GameState } from '../types';

export interface SaveSlotMeta {
  slotId: string;
  label: string;
  teamName: string;
  year: number;
  phase: GameState['phase'];
  seasonDay: number;
  updatedAt: number;
}

interface StoredSlot {
  meta: SaveSlotMeta;
  state: GameState;
}

const DB_NAME = 'pennant_mobile_db';
const STORE_NAME = 'saves';
const DB_VERSION = 1;
const LS_PREFIX = 'pennant_mobile_slot_';

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function buildMeta(slotId: string, label: string, state: GameState): SaveSlotMeta {
  return {
    slotId,
    label,
    teamName: state.teams[state.userTeamId]?.name ?? '球団',
    year: state.year,
    phase: state.phase,
    seasonDay: state.seasonDay,
    updatedAt: Date.now(),
  };
}

/**
 * Compacts overly large historical box-score payloads when saving so storage stays lean on iOS Safari
 * while preserving 100% of game scores for exact standings calculation across reloads.
 */
export function compactStateForSave(state: GameState): GameState {
  const nonUserRegularIds = state.recentResults
    .filter((g) => g.homeTeamId !== state.userTeamId && g.awayTeamId !== state.userTeamId && g.stage === 'regular')
    .slice(-60)
    .map((g) => g.id);
  const keepFullNonUser = new Set(nonUserRegularIds);

  const compactedResults = state.recentResults.map((g) => {
    const isUserOrPlayoff =
      g.homeTeamId === state.userTeamId || g.awayTeamId === state.userTeamId || g.stage !== 'regular';
    if (isUserOrPlayoff || keepFullNonUser.has(g.id)) {
      return g;
    }
    return {
      ...g,
      highlights: [],
      awayBatters: [],
      homeBatters: [],
      awayPitchers: [],
      homePitchers: [],
    };
  });

  return {
    ...state,
    recentResults: compactedResults,
  };
}

export async function saveGameToSlot(
  slotId: string,
  label: string,
  state: GameState,
): Promise<void> {
  const payload: StoredSlot = {
    meta: buildMeta(slotId, label, state),
    state: compactStateForSave(state),
  };

  if (hasIndexedDB()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(payload, slotId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return;
    } catch {
      // Fallback to localStorage below
    }
  }

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(`${LS_PREFIX}${slotId}`, JSON.stringify(payload));
  }
}

export async function loadGameFromSlot(slotId: string): Promise<GameState | null> {
  if (hasIndexedDB()) {
    try {
      const db = await openDb();
      const res = await new Promise<StoredSlot | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(slotId);
        req.onsuccess = () => resolve(req.result as StoredSlot | undefined);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (res?.state) return res.state;
    } catch {
      // Fallback to localStorage below
    }
  }

  if (typeof localStorage !== 'undefined') {
    const raw = localStorage.getItem(`${LS_PREFIX}${slotId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredSlot;
      return parsed.state ?? null;
    }
  }
  return null;
}

export async function deleteSaveSlot(slotId: string): Promise<void> {
  if (hasIndexedDB()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(slotId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // ignore
    }
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(`${LS_PREFIX}${slotId}`);
  }
}

export async function listSaveSlots(): Promise<SaveSlotMeta[]> {
  const slotIds = ['autosave', 'slot1', 'slot2', 'slot3'];
  const metas: SaveSlotMeta[] = [];

  if (hasIndexedDB()) {
    try {
      const db = await openDb();
      for (const id of slotIds) {
        const res = await new Promise<StoredSlot | undefined>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).get(id);
          req.onsuccess = () => resolve(req.result as StoredSlot | undefined);
          req.onerror = () => reject(req.error);
        });
        if (res?.meta) metas.push(res.meta);
      }
      db.close();
      if (metas.length > 0) return metas;
    } catch {
      // fallback
    }
  }

  if (typeof localStorage !== 'undefined') {
    for (const id of slotIds) {
      const raw = localStorage.getItem(`${LS_PREFIX}${id}`);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as StoredSlot;
          if (parsed.meta) metas.push(parsed.meta);
        } catch {
          // ignore
        }
      }
    }
  }
  return metas;
}

export function exportGameStateJson(state: GameState): string {
  return JSON.stringify(compactStateForSave(state));
}

export function importGameStateJson(jsonStr: string): GameState {
  const parsed = JSON.parse(jsonStr) as GameState;
  if (!parsed || !parsed.teams || !parsed.players || !parsed.userTeamId) {
    throw new Error('セーブデータの形式が正しくありません。');
  }
  return parsed;
}
