import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deleteSaveSlot,
  listSaveSlots,
  loadGameFromSlot,
  saveGameToSlot,
  type SaveSlotMeta,
} from '../storage/saveStore';
import type { GameState } from '../types';

export type MainTab = 'home' | 'roster' | 'stats' | 'management' | 'settings';

export function useGameState() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const stateRef = useRef<GameState | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [rosterSubTab, setRosterSubTab] = useState<'lineup' | 'pitching' | 'farm' | 'analysis' | 'strategy'>('lineup');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [showDigestModal, setShowDigestModal] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [saveSlots, setSaveSlots] = useState<SaveSlotMeta[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2800);
  }, []);

  const refreshSlots = useCallback(async () => {
    const metas = await listSaveSlots();
    setSaveSlots(metas);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const auto = await loadGameFromSlot('autosave');
        const metas = await listSaveSlots();
        if (mounted) {
          if (auto) {
            stateRef.current = auto;
            setGameState(auto);
          }
          setSaveSlots(metas);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const persistAutosave = useCallback(async (next: GameState) => {
    await saveGameToSlot('autosave', 'オートセーブ', next);
    const metas = await listSaveSlots();
    setSaveSlots(metas);
  }, []);

  const startNewFranchise = useCallback(
    async (newState: GameState) => {
      stateRef.current = newState;
      setGameState(newState);
      setActiveTab('home');
      await persistAutosave(newState);
    },
    [persistAutosave],
  );

  const mutateGame = useCallback(
    (mutator: (draft: GameState) => void) => {
      const current = stateRef.current;
      if (!current) return;
      const clone = structuredClone(current);
      mutator(clone);
      stateRef.current = clone;
      setGameState(clone);
      void persistAutosave(clone);
    },
    [persistAutosave],
  );

  const saveToNamedSlot = useCallback(
    async (slotId: string, label: string) => {
      const current = stateRef.current;
      if (!current) return;
      await saveGameToSlot(slotId, label, current);
      await refreshSlots();
      notify(`${label}にセーブしました`);
    },
    [notify, refreshSlots],
  );

  const loadFromSlot = useCallback(
    async (slotId: string) => {
      const loaded = await loadGameFromSlot(slotId);
      if (loaded) {
        stateRef.current = loaded;
        setGameState(loaded);
        setActiveTab('home');
        await persistAutosave(loaded);
        notify('データをロードしました');
      }
    },
    [notify, persistAutosave],
  );

  const removeSlot = useCallback(
    async (slotId: string) => {
      await deleteSaveSlot(slotId);
      await refreshSlots();
      notify('セーブスロットを削除しました');
    },
    [notify, refreshSlots],
  );

  const clearCurrentSession = useCallback(() => {
    stateRef.current = null;
    setGameState(null);
  }, []);

  return {
    gameState,
    loading,
    activeTab,
    setActiveTab,
    rosterSubTab,
    setRosterSubTab,
    selectedPlayerId,
    setSelectedPlayerId,
    selectedGameId,
    setSelectedGameId,
    showDigestModal,
    setShowDigestModal,
    showInstallGuide,
    setShowInstallGuide,
    saveSlots,
    toastMsg,
    notify,
    startNewFranchise,
    mutateGame,
    saveToNamedSlot,
    loadFromSlot,
    removeSlot,
    clearCurrentSession,
  };
}
