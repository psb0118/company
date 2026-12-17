import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { runAIDecisions, foundAIEntrant } from '../src/game/ai';
import type { FoundingConfig } from '../src/types/game';
import { rand } from '../src/game/rng';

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
});
