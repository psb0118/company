import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { runAIDecisions } from '../src/game/ai';
import { reconcileWorld } from '../src/game/engine';
import type { FoundingConfig } from '../src/types/game';

const config: FoundingConfig = {
  companyName: '저장 데이터 회귀 테스트',
  ceoName: '테스트',
  logoGlyph: 'T',
  color: '#38bdf8',
  hqCity: '서울',
  industry: 'it',
  initialCapital: 100_000_000_000,
  description: '저장 데이터 호환성 테스트',
  strategy: 'growth',
  difficulty: 'normal',
};

function makeWorld() {
  return createNewGame(config);
}

describe('save reconciliation regressions', () => {
  it('converts legacy interest deltas once and remains safe on repeated reconciliation', () => {
    const world = makeWorld();
    world.effects = [{
      id: 'legacy-rate-event',
      label: '이전 버전 금리 이벤트',
      daysLeft: 10,
      demandMultiplier: 1,
      costMultiplier: 1,
      productionMultiplier: 1,
      interestDelta: 0.3,
    }];

    reconcileWorld(world);
    expect(world.effects[0].interestDelta).toBeCloseTo(0.003, 10);

    // GameEngine may reconcile the same in-memory world more than once.
    reconcileWorld(world);
    expect(world.effects[0].interestDelta).toBeCloseTo(0.003, 10);
  });

  it('does not rescale interest deltas already stored as decimal rates', () => {
    const world = makeWorld();
    world.effects = [{
      id: 'modern-rate-event',
      label: '현재 버전 금리 이벤트',
      daysLeft: 10,
      demandMultiplier: 1,
      costMultiplier: 1,
      productionMultiplier: 1,
      interestDelta: 0.003,
    }];

    reconcileWorld(world);

    expect(world.effects[0].interestDelta).toBe(0.003);
  });

  it('initializes a missing legacy price level once from current average prices', () => {
    const world = makeWorld();
    world.industries.it.avgPrice = world.industries.it.avgPrice * 1.04;
    delete (world.economy as Partial<typeof world.economy>).priceLevel;

    reconcileWorld(world);
    expect(world.economy.priceLevel).toBeGreaterThan(1);
    expect(Number.isFinite(world.economy.priceLevel)).toBe(true);
    const reconciled = world.economy.priceLevel;

    reconcileWorld(world);
    expect(world.economy.priceLevel).toBe(reconciled);
  });

  it('repairs missing legacy company counters and schedules AI decisions safely', () => {
    const world = makeWorld();
    const competitor = world.companies.find((company) => !company.isPlayer && company.ai);
    if (!competitor?.ai) throw new Error('AI competitor missing');

    competitor.cashNegativeDays = undefined as unknown as number;
    competitor.ai.nextDecisionDay = undefined;

    reconcileWorld(world);
    expect(competitor.cashNegativeDays).toBe(0);

    runAIDecisions(world);
    expect(Number.isFinite(competitor.ai.nextDecisionDay)).toBe(true);
  });
});
