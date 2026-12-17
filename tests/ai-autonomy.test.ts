import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { runAIDecisions, foundAIEntrant } from '../src/game/ai';
import type { FoundingConfig } from '../src/types/game';
import { rand } from '../src/game/rng';
import { industryMarketConcentration } from '../src/game/market';

const config: FoundingConfig = {
  companyName: 'AI 자율성 테스트',
  ceoName: '테스트',
  logoGlyph: 'T',
  color: '#38bdf8',
  hqCity: '서울',
  industry: 'it',
  initialCapital: 100_000_000_000,
  description: 'AI 회귀 테스트',
  strategy: 'growth',
  difficulty: 'normal',
};

function makeWorld() {
  return createNewGame(config);
}

function aiCompanies(world: ReturnType<typeof makeWorld>) {
  return world.companies.filter((company) => !company.isPlayer && company.ai);
}

describe('autonomous competitor decisions', () => {
  it('spreads competitor decision dates instead of synchronizing every company', () => {
    const world = makeWorld();
    world.clock.day = 1;
    for (const company of aiCompanies(world)) {
      if (company.ai) company.ai.nextDecisionDay = undefined;
    }
    runAIDecisions(world);
    const scheduled = aiCompanies(world).map((company) => company.ai?.nextDecisionDay ?? 0);
    expect(Math.max(...scheduled)).toBeGreaterThan(Math.min(...scheduled));
  });

  it('keeps a strategy candidate stable before applying a strategic change', () => {
    const world = makeWorld();
    const company = aiCompanies(world)[0];
    if (!company?.ai) throw new Error('AI company missing');
    company.strategy = 'profit';
    company.ai.preferredStrategy = 'innovation';
    company.ai.strategyCandidate = 'innovation';
    company.ai.strategyCandidateSinceDay = 0;
    company.ai.nextDecisionDay = 60;
    world.clock.day = 60;
    runAIDecisions(world);
    expect(company.strategy).toBe('profit');
    company.ai.nextDecisionDay = 120;
    world.clock.day = 120;
    runAIDecisions(world);
    expect(company.strategy).toBe('innovation');
    expect(company.ai.strategyCandidate).toBeUndefined();
  });

  it('measures market concentration from normalized tracked market shares', () => {
    const world = makeWorld();
    const snapshot = world.market.it;
    snapshot.totalShareTracked = 1;
    snapshot.entries = [
      { companyId: 'a', companyName: 'A', color: '#111111', share: 0.5, revenue: 1, isPlayer: false },
      { companyId: 'b', companyName: 'B', color: '#222222', share: 0.5, revenue: 1, isPlayer: false },
    ];
    expect(industryMarketConcentration(world, 'it')).toBeCloseTo(0.5, 8);

    snapshot.entries[0].share = 0.9;
    snapshot.entries[1].share = 0.1;
    expect(industryMarketConcentration(world, 'it')).toBeCloseTo(0.82, 8);

    snapshot.totalShareTracked = 0;
    expect(industryMarketConcentration(world, 'it')).toBe(0);
  });

  it('creates a new entrant with independent assets and a distinct AI profile', () => {
    const world = makeWorld();
    const before = world.companies.length;
    const entrant = foundAIEntrant(world, 'bio');
    expect(world.companies).toHaveLength(before + 1);
    expect(entrant.isPlayer).toBe(false);
    expect(entrant.bankrupt).toBe(false);
    expect(entrant.cash).toBeGreaterThan(0);
    expect(entrant.employees.length).toBeGreaterThanOrEqual(8);
    expect(entrant.products.some((product) => product.status === 'active')).toBe(true);
    expect(entrant.facilities.some((facility) => facility.type === 'hq')).toBe(true);
    expect(entrant.facilities.some((facility) => facility.type === 'factory')).toBe(true);
    expect(entrant.ai?.preferredStrategy).toBeTruthy();
    expect(entrant.ai?.nextDecisionDay).toBeGreaterThan(world.clock.day);
  });

  it('restructures before declaring an insolvent AI competitor bankrupt', () => {
    const world = makeWorld();
    const company = aiCompanies(world)[0];
    if (!company?.ai) throw new Error('AI company missing');
    const originalStaff = company.employees.length;
    company.cash = -1_000_000_000_000_000;
    company.debt = 1_000_000_000_000_000;
    company.loans = [];
    for (const day of [30, 60, 90]) {
      world.clock.day = day;
      company.ai.nextDecisionDay = day;
      runAIDecisions(world);
      expect(company.bankrupt).toBe(false);
      expect(company.ai.crisisStage).toBeGreaterThan(0);
    }
    expect(company.marketingBudgetMonthly).toBe(0);
    expect(company.employees.length).toBeLessThan(originalStaff);
    world.clock.day = 120;
    company.ai.nextDecisionDay = 120;
    runAIDecisions(world);
    expect(company.bankrupt).toBe(true);
  });
  it('counts actual elapsed calendar days during an AI cash crisis', () => {
    const world = makeWorld();
    const company = aiCompanies(world)[0];
    if (!company?.ai) throw new Error('AI company missing');
    company.cash = -1_000_000_000_000_000;
    company.debt = 1_000_000_000_000_000;
    company.loans = [];
    company.cashNegativeDays = 0;
    company.ai.lastDecisionDay = 0;
    company.ai.nextDecisionDay = 35;
    world.clock.day = 35;

    runAIDecisions(world);

    expect(company.cashNegativeDays).toBe(35);
    expect(company.ai.crisisStage).toBe(1);
  });

  it('evaluates the quarterly startup roll only once per simulation day', () => {
    const world = makeWorld();
    world.clock.day = 90;
    for (const company of aiCompanies(world)) {
      if (company.ai) company.ai.nextDecisionDay = 1_000;
    }

    runAIDecisions(world);
    const rngAfterFirstCheck = world.rngState;
    expect(world.lastAIEntrantCheckDay).toBe(90);

    // A repeated call on the same day must not consume a second entrant-roll RNG sequence.
    runAIDecisions(world);

    expect(world.rngState).toBe(rngAfterFirstCheck);
  });

});
