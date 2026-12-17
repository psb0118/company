import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { runAIDecisions, foundAIEntrant, updateAICashDistress, aiEntryAttractiveness } from '../src/game/ai';
import { GameEngine } from '../src/game/engine';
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
    for (let day = 1; day <= 120; day += 1) {
      world.clock.day = day;
      updateAICashDistress(world);
      if ([30, 60, 90].includes(day)) {
        company.ai.nextDecisionDay = day;
        runAIDecisions(world);
        expect(company.bankrupt).toBe(false);
        expect(company.ai.crisisStage).toBeGreaterThan(0);
      }
    }
    expect(company.marketingBudgetMonthly).toBe(0);
    expect(company.employees.length).toBeLessThan(originalStaff);
    company.ai.nextDecisionDay = 120;
    runAIDecisions(world);
    expect(company.bankrupt).toBe(true);
    expect(company.bankruptDay).toBe(120);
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

    for (let day = 1; day <= 35; day += 1) {
      world.clock.day = day;
      updateAICashDistress(world);
    }
    runAIDecisions(world);

    expect(company.cashNegativeDays).toBe(35);
    expect(company.ai.crisisStage).toBe(1);
  });

  it('does not count positive-cash days before a crisis begins', () => {
    const world = makeWorld();
    const company = aiCompanies(world)[0];
    if (!company?.ai) throw new Error('AI company missing');
    company.cash = 1_000_000_000_000;
    company.debt = 1_000_000_000_000_000;
    company.loans = [];
    company.cashNegativeDays = 0;
    company.ai.nextDecisionDay = 30;

    for (let day = 1; day < 30; day += 1) {
      world.clock.day = day;
      updateAICashDistress(world);
    }
    company.cash = -1_000_000_000_000_000;
    world.clock.day = 30;
    updateAICashDistress(world);
    runAIDecisions(world);

    expect(company.cashNegativeDays).toBe(1);
    expect(company.ai.crisisStage).toBe(1);
  });

  it('resets AI cash distress immediately when daily cash recovers', () => {
    const world = makeWorld();
    const company = aiCompanies(world)[0];
    if (!company?.ai) throw new Error('AI company missing');
    company.cash = -1_000_000_000;
    company.cashNegativeDays = 20;
    company.ai.crisisStage = 2;

    world.clock.day = 21;
    updateAICashDistress(world);
    expect(company.cashNegativeDays).toBe(21);

    company.cash = 1_000_000_000;
    world.clock.day = 22;
    updateAICashDistress(world);

    expect(company.cashNegativeDays).toBe(0);
    expect(company.ai.crisisStage).toBe(0);
  });

  it('declares bankruptcy on the 120th consecutive negative-cash day', () => {
    const world = makeWorld();
    const company = aiCompanies(world)[0];
    if (!company?.ai) throw new Error('AI company missing');
    company.cash = -1_000_000_000_000_000;
    company.debt = 1_000_000_000_000_000;
    company.loans = [];
    company.cashNegativeDays = 0;
    company.ai.nextDecisionDay = 1_000;

    for (let day = 1; day <= 119; day += 1) {
      world.clock.day = day;
      updateAICashDistress(world);
    }
    expect(company.cashNegativeDays).toBe(119);
    expect(company.bankrupt).toBe(false);

    world.clock.day = 120;
    updateAICashDistress(world);
    runAIDecisions(world);

    expect(company.bankrupt).toBe(true);
    expect(company.bankruptDay).toBe(120);
  });

  it('counts a cash shortfall caused by month-end tax settlement on that day', () => {
    const world = makeWorld();
    const company = aiCompanies(world)[0];
    if (!company?.ai) throw new Error('AI company missing');

    company.cash = 10_000_000_000;
    company.products = [];
    company.employees = [];
    company.facilities = [];
    company.research = [];
    company.marketingBudgetMonthly = 0;
    company.currentMonth.revenue = 1_000_000_000_000;
    company.currentMonth.cogs = 0;
    company.currentMonth.salaries = 0;
    company.currentMonth.marketing = 0;
    company.currentMonth.rnd = 0;
    company.currentMonth.upkeep = 0;
    company.currentMonth.interest = 0;
    company.currentMonth.other = 0;
    company.cashNegativeDays = 0;
    company.ai.nextDecisionDay = 1_000;
    world.clock.day = 29;

    const engine = new GameEngine(world);
    engine.stepDay();

    expect(world.clock.day).toBe(30);
    expect(company.cash).toBeLessThan(0);
    expect(company.cashNegativeDays).toBe(1);
  });

  it('does not penalize an empty industry against a single-company industry', () => {
    const world = makeWorld();
    world.industries.manufacturing.growthRate = 0.02;
    world.industries.auto.growthRate = 0.02;
    world.market.manufacturing.entries = [];
    world.market.manufacturing.totalShareTracked = 0;
    expect(world.companies.some((company) => !company.isPlayer && company.industry === 'auto' && !company.bankrupt)).toBe(true);

    const empty = aiEntryAttractiveness(world, 'manufacturing', 0);
    const singleCompany = aiEntryAttractiveness(world, 'auto', 1);

    expect(empty.score).toBeLessThanOrEqual(singleCompany.score);
    expect(empty.chanceBonus).toBeGreaterThanOrEqual(singleCompany.chanceBonus);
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

  it('runs an AI decision only when due and does not repeat it on the same day', () => {
    const world = makeWorld();
    const company = aiCompanies(world)[0];
    if (!company?.ai) throw new Error('AI company missing');
    world.clock.day = 45;
    for (const other of aiCompanies(world)) {
      if (other.ai) other.ai.nextDecisionDay = 1_000;
    }
    company.ai.nextDecisionDay = 46;
    company.ai.lastDecisionDay = 0;

    runAIDecisions(world);
    expect(company.ai.lastDecisionDay).toBe(0);
    expect(company.ai.nextDecisionDay).toBe(46);

    world.clock.day = 46;
    runAIDecisions(world);
    expect(company.ai.lastDecisionDay).toBe(46);
    const nextDecisionDay = company.ai.nextDecisionDay ?? 0;
    expect(nextDecisionDay - 46).toBeGreaterThanOrEqual(30);
    expect(nextDecisionDay - 46).toBeLessThanOrEqual(38);

    const rngAfterDecision = world.rngState;
    runAIDecisions(world);
    expect(company.ai.lastDecisionDay).toBe(46);
    expect(company.ai.nextDecisionDay).toBe(nextDecisionDay);
    expect(world.rngState).toBe(rngAfterDecision);
  });

  it('schedules the next AI decision 30 to 38 days later by aggression', () => {
    const intervalFor = (aggression: number): number => {
      const world = makeWorld();
      const company = aiCompanies(world)[0];
      if (!company?.ai) throw new Error('AI company missing');
      world.clock.day = 45;
      for (const other of aiCompanies(world)) {
        if (other.ai) other.ai.nextDecisionDay = 1_000;
      }
      company.ai.personality = 'balanced';
      company.ai.aggression = aggression;
      company.ai.nextDecisionDay = 45;
      runAIDecisions(world);
      return (company.ai.nextDecisionDay ?? 0) - 45;
    };

    expect(intervalFor(0)).toBe(38);
    expect(intervalFor(1)).toBe(30);
  });

  it('skips bankrupt competitors and leaves their schedule untouched', () => {
    const world = makeWorld();
    const company = aiCompanies(world)[0];
    if (!company?.ai) throw new Error('AI company missing');
    world.clock.day = 45;
    for (const other of aiCompanies(world)) {
      if (other.ai) other.ai.nextDecisionDay = 1_000;
    }
    company.ai.nextDecisionDay = 45;
    company.bankrupt = true;
    company.bankruptDay = 12;

    runAIDecisions(world);

    expect(company.bankrupt).toBe(true);
    expect(company.bankruptDay).toBe(12);
    expect(company.ai.lastDecisionDay).toBe(0);
    expect(company.ai.nextDecisionDay).toBe(45);
  });
});
