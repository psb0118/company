import React, { useEffect } from 'react';
import type { ScreenId } from './types/game';
import { useGameStore } from './store/gameStore';
import { useAuthStore } from './store/authStore';
import { GameLoop } from './game/GameLoop';
import { Shell } from './features/Shell';
import { FoundingScreen } from './features/FoundingScreen';
import { DashboardScreen } from './features/screens/Dashboard';
import { CompanyScreen, DepartmentsScreen, OrgScreen } from './features/screens/CompanyScreens';
import { MarketingScreen, ProductionScreen, ProductsScreen, RnDScreen } from './features/screens/OperationsScreens';
import { CompetitorsScreen, EconomyScreen, FinanceScreen, MarketScreen } from './features/screens/FinanceScreens';
import { ExpansionScreen, SettingsScreen } from './features/screens/ExpansionSettings';
import { CityScreen } from './city/CityScreen';
import { firebaseConfigured } from './services/firebase';

function GameLoopHost() {
  const engine = useGameStore((state) => state.engine);
  useEffect(() => {
    if (!engine) return;
    const loop = new GameLoop(engine, {
      onAdvanced: () => useGameStore.setState((state) => ({ tick: state.tick + 1 })),
      onAutoSave: () => {
        void useGameStore.getState().saveSlot('autosave', true);
      },
    });
    loop.start();
    return () => loop.stop();
  }, [engine]);
  return null;
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[CORPORATE EMPIRE] render error', error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center p-6">
          <div className="max-w-lg rounded-xl border border-rose-500/30 bg-ink-900 p-6">
            <h1 className="text-lg font-semibold text-slate-100">화면을 표시할 수 없습니다</h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              예기치 않은 오류가 발생했습니다. 저장 데이터는 그대로 유지됩니다.
            </p>
            <pre className="mt-3 max-h-32 overflow-auto rounded bg-ink-950 p-2 text-[11px] text-rose-300">{this.state.error.message}</pre>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 rounded-md bg-cyan-500 px-4 py-2 text-sm font-medium text-ink-950 hover:bg-cyan-400"
            >
              다시 시작
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function GameContent() {
  const engine = useGameStore((state) => state.engine);
  const booted = useGameStore((state) => state.booted);
  const screen = useGameStore((state) => state.screen);

  if (!booted) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3">
        <div className="text-lg font-bold tracking-[0.2em] text-slate-200">CORPORATE EMPIRE</div>
        <div className="text-[11px] uppercase tracking-[0.4em] text-cyan-400/70">Loading</div>
      </div>
    );
  }

  if (!engine) return <FoundingScreen />;

  const screens: Record<ScreenId, React.ReactNode> = {
    dashboard: <DashboardScreen />,
    city: <CityScreen />,
    company: <CompanyScreen />,
    org: <OrgScreen />,
    departments: <DepartmentsScreen />,
    products: <ProductsScreen />,
    production: <ProductionScreen />,
    rnd: <RnDScreen />,
    marketing: <MarketingScreen />,
    finance: <FinanceScreen />,
    market: <MarketScreen />,
    competitors: <CompetitorsScreen />,
    economy: <EconomyScreen />,
    expansion: <ExpansionScreen />,
    settings: <SettingsScreen />,
  };

  return (
    <Shell>
      <GameLoopHost />
      {screens[screen]}
    </Shell>
  );
}

/**
 * Standing sales are paid as soon as the seller opens the game, and purchases
 * that the seller refused are refunded. This runs once per loaded game.
 */
function useMarketAutoSettle(): void {
  const engine = useGameStore((state) => state.engine);
  const userId = useAuthStore((state) => state.user?.uid);

  useEffect(() => {
    if (!engine || !userId || !firebaseConfigured()) return;
    let active = true;
    void (async () => {
      try {
        const market = await import('./services/globalMarket');
        const sales = await market.autoSettleSales(userId, engine.world);
        const purchases = await market.reconcilePurchases(userId, engine.world);
        if (!active) return;
        const messages: string[] = [];
        if (sales.settled > 0) messages.push(`지분 판매 대금 ${Math.round(sales.total / 1e8)}억원을 자동 정산했습니다.`);
        if (purchases.refunded > 0) messages.push(`취소된 인수 ${purchases.refunded}건의 대금을 돌려받았습니다.`);
        if (messages.length === 0) return;
        useGameStore.setState((state) => ({ tick: state.tick + 1 }));
        const saved = await useGameStore.getState().flushSave();
        useGameStore
          .getState()
          .showToast(saved ? messages.join(' ') : `${messages.join(' ')} 자동 저장에 실패했습니다. 직접 저장하세요.`, saved ? 'success' : 'error');
      } catch {
        // Offline or missing Firestore: nothing is lost, the next open retries.
      }
    })();
    return () => {
      active = false;
    };
  }, [engine, userId]);
}

export default function App() {
  const screen = useGameStore((state) => state.screen);
  useMarketAutoSettle();

  useEffect(() => {
    void useGameStore.getState().boot();
    useAuthStore.getState().init();
  }, []);

  useEffect(() => {
    const api = window.corporateEmpire;
    if (!api) return;
    return api.onRequestSave(() => {
      void useGameStore
        .getState()
        .saveSlot('autosave', true)
        .finally(() => api.notifySaveComplete());
    });
  }, []);

  useEffect(() => {
    document.title = `CORPORATE EMPIRE · ${screen}`;
  }, [screen]);

  return (
    <ErrorBoundary>
      <GameContent />
    </ErrorBoundary>
  );
}
