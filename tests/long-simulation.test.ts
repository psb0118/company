import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { GameEngine } from '../src/game/engine';
import { HISTORY_MONTHS, INDUSTRY_IDS } from '../src/game/constants';
import { industryMarketConcentration } from '../src/game/market';
import type { FoundingConfig } from '../src/types/game';

const config: FoundingConfig = {
  companyName: '10년 시뮬레이션 테스트',
  ceoName: '테스트',
  logoGlyph: 'T',
  color: '#38bdf8',
  hqCity: '서울',
  industry: 'it',
  initialCapital: 100_000_000_000,
  description: '장기 시뮬레이션 회귀 테스트',
  strategy: 'growth',
  difficulty: 'normal',
};

describe('long-term world simulation', () => {
  it('keeps the economy and autonomous competitors valid over ten simulated years', () => {
    const world = createNewGame(config);
    // Keep the player solvent so this test measures the autonomous world, not a player game-over.
    const player = world.companies.find((company) => company.isPlayer);
    if (!player) throw new Error('Player company missing');
    player.cash = 1e30;
    player.debt = 0;
    player.loans = [];

    // Fix the simulation RNG after world creation for repeatable daily decisions.
    world.rngState = 0x5eed1234;

    const engine = new GameEngine(world);
    engine.stepDays(3600);

    expect(world.clock.day).toBe(3600);
    expect(world.stats.daysSimulated).toBe(3600);
    expect(world.economy.history).toHaveLength(HISTORY_MONTHS);

    const activeCompanies = world.companies.filter((company) => !company.bankrupt);
    const activeCompetitors = activeCompanies.filter((company) => !company.isPlayer);
    expect(activeCompetitors.length).toBeGreaterThan(0);

    for (const company of world.companies) {
      expect(Number.isFinite(company.cash)).toBe(true);
      expect(Number.isFinite(company.debt)).toBe(true);
      expect(Number.isFinite(company.sharePrice)).toBe(true);
      for (const product of company.products) {
        expect(Number.isFinite(product.price)).toBe(true);
        expect(Number.isFinite(product.dailyDemand)).toBe(true);
        expect(Number.isFinite(product.marketShare)).toBe(true);
      }
    }

    for (const industry of INDUSTRY_IDS) {
      const concentration = industryMarketConcentration(world, industry);
      expect(Number.isFinite(concentration)).toBe(true);
      expect(concentration).toBeGreaterThanOrEqual(0);
      expect(concentration).toBeLessThanOrEqual(1);
    }
  }, 60_000);
});
