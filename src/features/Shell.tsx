import React, { useEffect } from 'react';
import type { ScreenId, Speed } from '../types/game';
import { useGameStore, useWorld } from '../store/gameStore';
import { useCurrentCompany } from '../store/gameStore';
import { INDUSTRIES } from '../game/data/industries';
import { valuationOf } from '../game/finance';
import { departmentEffect } from '../game/employees';
import { formatDate, monthLabel, moneyShort } from '../game/rng';
import { NAVIGATION, SCREEN_TITLES } from './navigation';
import { SPEEDS } from '../game/constants';
import { Badge, Button } from './ui';
import { AccountBadge } from './AccountBadge';

const CYCLE_LABEL: Record<string, string> = {
  expansion: '확장',
  peak: '정점',
  recession: '침체',
  trough: '바닥',
};

function SpeedControls() {
  const world = useWorld();
  const setSpeed = useGameStore((state) => state.setSpeed);
  const togglePause = useGameStore((state) => state.togglePause);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (event.code === 'Space') {
        event.preventDefault();
        togglePause();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [togglePause]);

  return (
    <div className="flex items-center gap-1">
      <button
        onClick={togglePause}
        title="일시정지 (Space)"
        className={`flex h-8 w-8 items-center justify-center rounded-md border text-sm ${
          world.clock.paused ? 'border-amber-400/40 bg-amber-400/10 text-amber-300' : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
        }`}
      >
        {world.clock.paused ? '▶' : '❚❚'}
      </button>
      <div className="flex items-center rounded-md border border-white/5 bg-ink-950/60 p-0.5">
        {SPEEDS.map((speed) => (
          <button
            key={speed.value}
            onClick={() => setSpeed(speed.value as Speed)}
            className={`min-w-[34px] rounded px-2 py-1 text-[11px] font-medium transition-colors ${
              world.clock.speed === speed.value && !(speed.value === 0 && !world.clock.paused)
                ? 'bg-cyan-500/20 text-cyan-300'
                : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            {speed.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function GameOverOverlay() {
  const { company } = useCurrentCompany();
  const abandonGame = useGameStore((state) => state.abandonGame);
  const go = useGameStore((state) => state.go);
  if (!company.bankrupt) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-6">
      <div className="w-full max-w-lg rounded-xl border border-rose-500/30 bg-ink-900 p-6 shadow-2xl">
        <div className="mb-2 text-xs font-semibold uppercase tracking-widest text-rose-400">Game Over</div>
        <h2 className="text-2xl font-bold text-slate-100">기업이 파산했습니다</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          {company.name}은(는) 현금 흐름 악화와 채무 한도 초과로 법원에 파산을 신청했습니다. 120일 이상의 적자와 마이너스 현금이 누적된 결과입니다.
          저장된 세이브를 불러와 다시 도전할 수 있습니다.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => go('settings')}>세이브 불러오기</Button>
          <Button variant="secondary" onClick={abandonGame}>
            새 게임 시작
          </Button>
        </div>
      </div>
    </div>
  );
}

function Toast() {
  const toast = useGameStore((state) => state.toast);
  const dismiss = useGameStore((state) => state.dismissToast);
  if (!toast) return null;
  const tone =
    toast.kind === 'success'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
      : toast.kind === 'error'
        ? 'border-rose-500/30 bg-rose-500/15 text-rose-200'
        : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-100';
  return (
    <button
      onClick={dismiss}
      className={`rise fixed bottom-5 right-5 z-[70] max-w-sm rounded-lg border px-4 py-3 text-left text-xs leading-relaxed shadow-2xl ${tone}`}
    >
      {toast.message}
    </button>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const screen = useGameStore((state) => state.screen);
  const go = useGameStore((state) => state.go);
  const saveSlot = useGameStore((state) => state.saveSlot);
  const saving = useGameStore((state) => state.saving);
  const lastSavedAt = useGameStore((state) => state.lastSavedAt);
  const industry = INDUSTRIES[company.industry];
  const valuation = valuationOf(company, world);
  const stockout = company.products.some((product) => product.launchedDay < world.clock.day && product.dailyDemand > 0 && product.lostUnits > product.dailyDemand * 0.12);
  const lowCash = company.cash < 0;
  const canHire = company.employees.length < 30 + company.facilities.filter((f) => f.type === 'hq').length * 30;
  void canHire;

  return (
    <div className="flex min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[236px] flex-col border-r border-white/5 bg-ink-950/90 px-3 py-4 lg:flex">
        <div className="px-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 text-sm text-cyan-300">◆</div>
            <div>
              <div className="text-[13px] font-bold tracking-[0.14em] text-slate-100">CORPORATE</div>
              <div className="text-[10px] font-semibold tracking-[0.42em] text-cyan-400/80">EMPIRE</div>
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-white/5 bg-white/[0.02] p-3">
          <div className="flex items-center gap-2">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-md text-lg"
              style={{ backgroundColor: `${company.color}22`, border: `1px solid ${company.color}55` }}
            >
              {company.logoGlyph}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-100">{company.name}</div>
              <div className="truncate text-[10px] text-slate-500">{industry.name}</div>
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[10px] text-slate-500">
            <span>기업가치</span>
            <span className="tabular font-medium text-slate-300">{moneyShort(valuation)}원</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
            <span>신용등급</span>
            <span className="font-medium text-slate-300">{company.creditRating}</span>
          </div>
        </div>

        <nav className="mt-4 flex-1 overflow-y-auto pr-1">
          {NAVIGATION.map((group) => (
            <div key={group.title} className="mb-3">
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-600">{group.title}</div>
              {group.items.map((item) => (
                <button
                  key={item.id}
                  onClick={() => go(item.id)}
                  className={`mb-0.5 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                    screen === item.id ? 'bg-cyan-500/10 font-medium text-cyan-300' : 'text-slate-400 hover:bg-white/[0.03] hover:text-slate-200'
                  }`}
                >
                  <span className="w-4 text-center text-[13px] opacity-80">{item.icon}</span>
                  {item.label}
                  {item.id === 'dashboard' && (lowCash || stockout) && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-amber-400" />}
                  {item.id === 'settings' && <span className="ml-auto text-[9px] text-emerald-400/70">{lastSavedAt ? '저장됨' : '자동저장'}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="mt-2 border-t border-white/5 pt-2 text-[10px] text-slate-600">
          <div className="flex items-center justify-between">
            <span>게임 버전</span>
            <span>1.0.0</span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span>저장 방식</span>
            <span>{window.corporateEmpire ? 'SQLite' : '브라우저'}</span>
          </div>
        </div>
      </aside>

      <div className="flex min-h-screen w-full flex-col lg:pl-[236px]">
        <header className="sticky top-0 z-20 border-b border-white/5 bg-ink-950/85 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <div className="flex items-center gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-sm font-semibold text-slate-100">{SCREEN_TITLES[screen].title}</h1>
                  <Badge tone="muted">{monthLabel(world.clock.day)}</Badge>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">{SCREEN_TITLES[screen].subtitle}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden items-center gap-3 rounded-md border border-white/5 bg-white/[0.02] px-3 py-1.5 md:flex">
                <div>
                  <div className="text-[9px] uppercase tracking-wider text-slate-600">현금</div>
                  <div className={`tabular text-xs font-semibold ${company.cash < 0 ? 'text-rose-400' : 'text-slate-100'}`}>
                    {moneyShort(company.cash)}원
                  </div>
                </div>
                <div className="h-6 w-px bg-white/5" />
                <div>
                  <div className="text-[9px] uppercase tracking-wider text-slate-600">경기</div>
                  <div className="text-xs font-medium text-slate-200">
                    {CYCLE_LABEL[world.economy.cycle]} <span className="text-[10px] text-slate-500">{world.economy.gdpGrowth.toFixed(1)}%</span>
                  </div>
                </div>
              </div>
              <AccountBadge />
              <SpeedControls />
              <Button size="sm" variant="secondary" onClick={() => void saveSlot('slot1')} disabled={saving}>
                {saving ? '저장 중…' : '저장'}
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.04] px-4 py-1.5 text-[11px] text-slate-500">
            <span className="tabular">{formatDate(world.clock.day)}</span>
            <span className="text-slate-700">·</span>
            <span>{world.stats.daysSimulated.toLocaleString()}일 경과</span>
            <span className="text-slate-700">·</span>
            <span>직원 {company.employees.length.toLocaleString()}명</span>
            <span className="text-slate-700">·</span>
            <span>시설 {company.facilities.length.toLocaleString()}개</span>
            {lowCash && <Badge tone="negative">현금 부족</Badge>}
            {stockout && <Badge tone="warning">재고 부족</Badge>}
            {world.effects.length > 0 && <Badge tone="accent">경제 이벤트 {world.effects.length}</Badge>}
            <span className="ml-auto flex items-center gap-2">
              <span className={`h-1.5 w-1.5 rounded-full ${world.clock.paused ? 'bg-amber-400' : 'bg-emerald-400'}`} />
              {world.clock.paused ? '일시정지' : `${world.clock.speed}배속 진행 중`}
              <button onClick={() => go('settings')} className="ml-1 text-slate-500 hover:text-cyan-300">
                설정
              </button>
            </span>
          </div>
        </header>

        <nav className="flex gap-1 overflow-x-auto border-b border-white/5 bg-ink-950/60 px-2 py-1.5 lg:hidden">
          {NAVIGATION.flatMap((group) => group.items).map((item) => (
            <button
              key={item.id}
              onClick={() => go(item.id)}
              className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] ${
                screen === item.id ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.icon} {item.label}
            </button>
          ))}
        </nav>

        <main className="min-h-0 flex-1 px-4 py-4">{children}</main>
      </div>

      <GameOverOverlay />
      <Toast />
    </div>
  );
}

export function ScreenRouter({ screens }: { screens: Record<ScreenId, React.ReactNode> }) {
  const screen = useGameStore((state) => state.screen);
  return <>{screens[screen]}</>;
}
