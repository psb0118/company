import { create } from 'zustand';
import type { ActionResult, FoundingConfig, ScreenId, Speed, WorldState } from '../types/game';
import { GameEngine } from '../game/engine';
import { createNewGame } from '../game/founding';
import { recomputeMarket } from '../game/market';
import {
  deleteSave as deleteSaveRemote,
  listSaves,
  loadWorld,
  saveWorld,
  type SaveSlotId,
  type SaveSummary,
} from '../services/persistence';

export type ToastKind = 'info' | 'success' | 'error';

export interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

interface GameStore {
  engine: GameEngine | null;
  tick: number;
  screen: ScreenId;
  toast: Toast | null;
  slots: SaveSummary[];
  saving: boolean;
  loading: boolean;
  booted: boolean;
  lastSavedAt: string | null;
  storageMode: 'sqlite' | 'browser';
  startGame: (config: FoundingConfig) => void;
  loadSlot: (slot: string) => Promise<boolean>;
  saveSlot: (slot: SaveSlotId, silent?: boolean) => Promise<boolean>;
  /** Saves right after a trade, waiting for any save that is already running. */
  flushSave: () => Promise<boolean>;
  deleteSlot: (slot: string) => Promise<void>;
  refreshSlots: () => Promise<void>;
  act: (action: (world: WorldState) => ActionResult) => void;
  go: (screen: ScreenId) => void;
  setSpeed: (speed: Speed) => void;
  togglePause: () => void;
  showToast: (message: string, kind?: ToastKind) => void;
  dismissToast: () => void;
  abandonGame: () => void;
  boot: () => Promise<void>;
  adoptWorld: (world: WorldState) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useGameStore = create<GameStore>((set, get) => ({
  engine: null,
  tick: 0,
  screen: 'dashboard',
  toast: null,
  slots: [],
  saving: false,
  loading: false,
  booted: false,
  lastSavedAt: null,
  storageMode: typeof window !== 'undefined' && window.corporateEmpire ? 'sqlite' : 'browser',

  boot: async () => {
    const slots = await listSaves();
    set({ slots, booted: true });
  },

  startGame: (config) => {
    const world = createNewGame(config);
    world.clock.paused = false;
    world.clock.speed = 1;
    const engine = new GameEngine(world);
    recomputeMarket(world);
    set({ engine, tick: get().tick + 1, screen: 'dashboard', toast: { id: Date.now(), message: `${world.companies.find((c) => c.isPlayer)?.name} 창업을 완료했습니다.`, kind: 'success' } });
    void get().saveSlot('autosave', true);
    void get().refreshSlots();
  },

  adoptWorld: (world) => {
    const engine = new GameEngine(world);
    recomputeMarket(world);
    set({ engine, tick: get().tick + 1, screen: 'dashboard' });
    void get().refreshSlots();
  },

  loadSlot: async (slot) => {
    set({ loading: true });
    const result = await loadWorld(slot);
    if (!result.ok) {
      set({ loading: false });
      get().showToast(result.error, 'error');
      return false;
    }
    const engine = new GameEngine(result.world);
    recomputeMarket(result.world);
    set({
      engine,
      tick: get().tick + 1,
      screen: 'dashboard',
      loading: false,
      lastSavedAt: null,
      toast: { id: Date.now(), message: '세이브를 불러왔습니다.', kind: 'success' },
    });
    return true;
  },

  saveSlot: async (slot, silent = false) => {
    const engine = get().engine;
    if (!engine) return false;
    if (get().saving) {
      if (!silent) get().showToast('저장 중입니다. 잠시 후 다시 시도하세요.', 'info');
      return false;
    }
    set({ saving: true });
    const result = await saveWorld(slot, engine.world);
    const slots = await listSaves();
    set({ saving: false, slots, lastSavedAt: result.ok ? new Date().toISOString() : get().lastSavedAt });
    if (result.ok) {
      if (!silent) get().showToast(slot === 'autosave' ? '자동 저장 완료' : '세이브를 저장했습니다.', 'success');
    } else {
      get().showToast(result.error ?? '저장에 실패했습니다.', 'error');
    }
    return result.ok;
  },

  flushSave: async () => {
    for (let attempt = 0; attempt < 10 && get().saving; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    if (await get().saveSlot('autosave', true)) return true;
    // One retry covers a save that started between the wait and the call.
    await new Promise((resolve) => setTimeout(resolve, 300));
    return get().saveSlot('autosave', true);
  },

  deleteSlot: async (slot) => {
    const result = await deleteSaveRemote(slot);
    if (!result.ok) {
      get().showToast(result.error ?? '삭제에 실패했습니다.', 'error');
      return;
    }
    await get().refreshSlots();
    get().showToast('세이브를 삭제했습니다.', 'info');
  },

  refreshSlots: async () => {
    const slots = await listSaves();
    set({ slots });
  },

  act: (action) => {
    const engine = get().engine;
    if (!engine) return;
    const result = action(engine.world);
    recomputeMarket(engine.world);
    set({ tick: get().tick + 1 });
    if (result.message) get().showToast(result.message, result.ok ? 'success' : 'error');
  },

  go: (screen) => set({ screen }),

  setSpeed: (speed) => {
    const engine = get().engine;
    if (!engine) return;
    engine.world.clock.speed = speed;
    engine.world.clock.paused = speed === 0;
    set({ tick: get().tick + 1 });
  },

  togglePause: () => {
    const engine = get().engine;
    if (!engine) return;
    const clock = engine.world.clock;
    if (clock.paused || clock.speed === 0) {
      clock.paused = false;
      clock.speed = clock.speed === 0 ? 1 : clock.speed;
    } else {
      clock.paused = true;
    }
    set({ tick: get().tick + 1 });
  },

  showToast: (message, kind = 'info') => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: { id: Date.now(), message, kind } });
    toastTimer = setTimeout(() => set({ toast: null }), 4200);
  },

  dismissToast: () => set({ toast: null }),

  abandonGame: () => {
    set({ engine: null, screen: 'dashboard', tick: get().tick + 1 });
    void get().refreshSlots();
  },
}));

export function useWorld(): WorldState {
  useGameStore((state) => state.tick);
  const engine = useGameStore.getState().engine;
  if (!engine) throw new Error('게임이 시작되지 않았습니다.');
  return engine.world;
}

export function useCurrentCompany() {
  const world = useWorld();
  const company = world.companies.find((item) => item.isPlayer);
  if (!company) throw new Error('플레이어 기업이 없습니다.');
  return { world, company };
}
