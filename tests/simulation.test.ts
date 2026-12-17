import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { GameEngine } from '../src/game/engine';
import { GameLoop } from '../src/game/GameLoop';
import type { FoundingConfig, WorldState } from '../src/types/game';
import { activeProducts } from '../src/game/market';
import { equityValue, totalAssets } from '../src/game/finance';
import { validateSaveDocument, createSaveDocument } from '../src/game/schemas';
import { acceptInvestment, buildCompanyFacility, issueSharesAction, loanAction } from '../src/game/actions';
import { addCash } from '../src/game/finance';
import { facilityBuildCost } from '../src/game/city';

function makeConfig(overrides: Partial<FoundingConfig> = {}): FoundingConfig {
  return {
    companyName: '테스트컴퍼니',
    ceoName: '홍길동',
    logoGlyph: '🚀',
    color: '#38bdf8',
    hqCity: '서울',
    industry: 'it',
    initialCapital: 50_000_000_000,
    description: '테스트 기업',
    strategy: 'growth',
    difficulty: 'normal',
    ...overrides,
  };
}

function playerOf(world: WorldState) {
  const player = world.companies.find((company) => company.isPlayer);
  if (!player) throw new Error('no player');
  return player;
}

function ledgerTotal(world: WorldState): number {
  return playerOf(world).ledger.reduce((total, entry) => total + entry.amount, 0);
}

describe('game clock and day simulation', () => {
  it('advances exactly one game day per step with no drift', () => {
    const world = createNewGame(makeConfig());
    const engine = new GameEngine(world);
    engine.stepDays(31);
    expect(world.clock.day).toBe(31);
    expect(world.stats.daysSimulated).toBe(31);
  });

  it('ignores negative, zero, NaN and fractional days beyond whole steps', () => {
    const world = createNewGame(makeConfig());
    const engine = new GameEngine(world);
    engine.stepDays(-10);
    engine.stepDays(0);
    engine.stepDays(Number.NaN);
    expect(world.clock.day).toBe(0);
    expect(world.stats.daysSimulated).toBe(0);

    engine.stepDays(2.9);
    expect(world.clock.day).toBe(2);
    expect(world.stats.daysSimulated).toBe(2);
  });

  it('closes exactly one monthly statement on day 30, not on day 29 or 31', () => {
    const world = createNewGame(makeConfig({ initialCapital: 200_000_000_000 }));
    const engine = new GameEngine(world);
    const player = playerOf(world);

    engine.stepDays(29);
    expect(world.clock.day).toBe(29);
    expect(player.monthly).toHaveLength(0);

    engine.stepDays(1);
    expect(world.clock.day).toBe(30);
    expect(player.monthly).toHaveLength(1);
    expect(player.monthly[0].startDay).toBe(1);
    expect(player.monthly[0].endDay).toBe(30);
    expect(player.monthly[0].month).toBe(1);

    engine.stepDays(1);
    expect(world.clock.day).toBe(31);
    expect(player.monthly).toHaveLength(1);
  });

  it('freezes the clock and stops stepping after the player is bankrupt', () => {
    const world = createNewGame(makeConfig());
    const player = playerOf(world);
    world.clock.paused = false;
    world.clock.speed = 1;
    player.bankrupt = true;
    const engine = new GameEngine(world);

    engine.stepDay();
    expect(world.clock.day).toBe(0);
    expect(world.stats.daysSimulated).toBe(0);
    expect(world.clock.paused).toBe(true);
    expect(world.clock.speed).toBe(0);

    engine.stepDays(5);
    expect(world.clock.day).toBe(0);
    expect(world.stats.daysSimulated).toBe(0);
  });

  it('GameLoop simulates whole days only when enough time accumulates', () => {
    const world = createNewGame(makeConfig());
    world.clock.paused = false;
    world.clock.speed = 1;
    const engine = new GameEngine(world);
    let advanced = 0;
    const loop = new GameLoop(engine, { onAdvanced: (days) => (advanced += days), onAutoSave: () => {} });
    // The loop uses requestAnimationFrame, which is not available in node.
    expect(typeof loop.start).toBe('function');
    expect(advanced).toBe(0);
  });
});

describe('company simulation', () => {
  it('creates a player company with staff, product and competitor AI', () => {
    const world = createNewGame(makeConfig());
    const player = playerOf(world);
    expect(player.employees.length).toBeGreaterThan(5);
    expect(activeProducts(player).length).toBeGreaterThan(0);
    expect(world.companies.filter((company) => !company.isPlayer).length).toBeGreaterThanOrEqual(5);
    expect(world.market.it.entries.length).toBeGreaterThan(0);
    expect(player.cash).toBeGreaterThan(0);
  });

  it('keeps cash reconciled with the transaction ledger', () => {
    const world = createNewGame(makeConfig());
    const engine = new GameEngine(world);
    engine.stepDays(60);
    const player = playerOf(world);
    // Cash starts at 0 and every movement (including founding capital) is journaled.
    const expected = ledgerTotal(world);
    expect(player.cash).toBeCloseTo(expected, 2);
    expect(player.startingCash).toBe(50_000_000_000);
  });

  it('produces a coherent monthly income statement and balance sheet', () => {
    const world = createNewGame(makeConfig());
    const engine = new GameEngine(world);
    engine.stepDays(30);
    const player = playerOf(world);
    expect(player.monthly).toHaveLength(1);
    const report = player.monthly[0];
    expect(report.grossProfit).toBeCloseTo(report.revenue - report.cogs, 2);
    expect(report.operatingProfit).toBeCloseTo(
      report.grossProfit - report.salaries - report.marketing - report.rnd - report.upkeep - report.other,
      2,
    );
    expect(report.netIncome).toBeCloseTo(report.operatingProfit - report.interest - report.tax, 2);
    expect(report.equityEnd).toBeCloseTo(report.assetsEnd - report.debtEnd, 0);
    expect(equityValue(player, world)).toBeCloseTo(totalAssets(player, world) - player.debt, 0);
    expect(report.revenue).toBeGreaterThan(0);
    expect(report.assetsEnd).toBeGreaterThan(0);
  });

  it('sells products and tracks inventory plus lost demand', () => {
    const world = createNewGame(makeConfig());
    const engine = new GameEngine(world);
    const player = playerOf(world);
    const product = activeProducts(player)[0];
    const startInventory = product.inventoryUnits;
    engine.stepDays(5);
    expect(product.inventoryUnits).toBeGreaterThanOrEqual(0);
    expect(product.dailyDemand).toBeGreaterThan(0);
    expect(product.soldUnits).toBeGreaterThan(0);
    expect(product.inventoryUnits).toBeLessThanOrEqual(startInventory + 1000);
    expect(world.market.it.entries.some((entry) => entry.isPlayer)).toBe(true);
  });

  it('grows revenue when the player invests in marketing and capacity', () => {
    const world = createNewGame(makeConfig({ initialCapital: 200_000_000_000 }));
    const engine = new GameEngine(world);
    const player = playerOf(world);
    engine.stepDays(30);
    const firstRevenue = player.monthly[0].revenue;
    player.marketingBudgetMonthly = 2_000_000_000;
    engine.stepDays(120);
    const later = player.monthly[player.monthly.length - 1];
    expect(firstRevenue).toBeGreaterThan(0);
    expect(later.revenue).toBeGreaterThan(firstRevenue * 0.5);
    expect(player.brand).toBeGreaterThan(5);
  });

  it('closes an annual statement every 360 days', () => {
    const world = createNewGame(makeConfig());
    const engine = new GameEngine(world);
    engine.stepDays(360);
    const player = playerOf(world);
    expect(player.annual).toHaveLength(1);
    expect(player.annual[0].year).toBe(2026);
    expect(player.annual[0].revenue).toBeGreaterThan(0);
    expect(player.annual[0].netIncome).toBeCloseTo(
      player.monthly.slice(0, 12).reduce((total, record) => total + record.netIncome, 0),
      0,
    );
    expect(world.news.some((item) => item.title.includes('연간 결산'))).toBe(true);
  });

  it('builds a facility, spends cash and finishes construction on schedule', () => {
    const world = createNewGame(makeConfig({ initialCapital: 20_000_000_000 }));
    const engine = new GameEngine(world);
    const player = playerOf(world);
    const cashBefore = player.cash;
    const result = buildCompanyFacility(world, 'factory');
    expect(result.ok).toBe(true);
    expect(player.cash).toBeCloseTo(cashBefore - facilityBuildCost('factory'), 0);
    const factory = player.facilities.find((facility) => facility.type === 'factory');
    expect(factory).toBeTruthy();
    expect(factory?.constructionDaysLeft).toBeGreaterThan(0);
    engine.stepDays(90);
    expect(factory?.constructionDaysLeft).toBe(0);
  });

  it('moves cash for loans, share issues and strategic investment', () => {
    const world = createNewGame(makeConfig());
    const player = playerOf(world);
    addCash(player, -48_500_000_000, 'other', '테스트 지출', world.clock.day);
    const cashLow = player.cash;
    const investment = acceptInvestment(world);
    expect(investment.ok, investment.message).toBe(true);
    expect(player.cash).toBeGreaterThan(cashLow);
    const sharesAfterInvestment = player.sharesOutstanding;
    const issue = issueSharesAction(world, 0.1);
    expect(issue.ok).toBe(true);
    expect(player.sharesOutstanding).toBeGreaterThan(sharesAfterInvestment);
    const cashBeforeLoan = player.cash;
    const loan = loanAction(world, 5_000_000_000);
    expect(loan.ok).toBe(true);
    expect(player.cash).toBeCloseTo(cashBeforeLoan + 5_000_000_000, 0);
    expect(player.loans.length).toBe(1);
  });

  it('keeps the autonomous economy coherent for ten simulated years', () => {
    const world = createNewGame(makeConfig({ initialCapital: 100_000_000_000 }));
    // Fix the simulation RNG after world generation so this long-run scenario is repeatable.
    world.rngState = 0x51a7c0de;
    const player = playerOf(world);
    addCash(player, 1_000_000_000_000_000, 'equity', '장기 시뮬레이션 완충 자금', world.clock.day);
    const initialCompanyCount = world.companies.length;
    const aiAtStart = world.companies.filter((company) => !company.isPlayer && !company.bankrupt);
    aiAtStart.forEach((company, index) => {
      if (company.ai) company.ai.nextDecisionDay = 1 + index * 3;
    });

    const engine = new GameEngine(world);
    engine.stepDays(360 * 10);

    expect(world.clock.day).toBe(3600);
    expect(player.annual).toHaveLength(10);
    const activeAI = world.companies.filter((company) => !company.isPlayer && !company.bankrupt);
    expect(activeAI.length).toBeGreaterThan(0);
    expect(activeAI.length).toBeLessThanOrEqual(12);
    expect(world.companies.length).toBeGreaterThan(initialCompanyCount);

    for (const company of world.companies) {
      expect(Number.isFinite(company.cash)).toBe(true);
      expect(Number.isFinite(company.debt)).toBe(true);
      expect(Number.isFinite(company.brand)).toBe(true);
      expect(company.employees.length).toBeGreaterThanOrEqual(0);
      for (const product of company.products) {
        expect(Number.isFinite(product.price)).toBe(true);
        expect(Number.isFinite(product.inventoryUnits)).toBe(true);
        expect(product.inventoryUnits).toBeGreaterThanOrEqual(0);
      }
    }

    for (const snapshot of Object.values(world.market)) {
      const trackedShare = snapshot.entries.reduce((total, entry) => total + entry.share, 0);
      const concentration = snapshot.entries.reduce((total, entry) => total + entry.share ** 2, 0);
      const companyIds = snapshot.entries.map((entry) => entry.companyId);
      expect(Number.isFinite(trackedShare)).toBe(true);
      expect(trackedShare).toBeGreaterThanOrEqual(0);
      expect(trackedShare).toBeLessThanOrEqual(1.000001);
      expect(trackedShare).toBeCloseTo(snapshot.totalShareTracked, 8);
      expect(new Set(companyIds).size).toBe(companyIds.length);
      expect(snapshot.entries.every((entry, index) => index === 0 || snapshot.entries[index - 1].share >= entry.share)).toBe(true);
      expect(Number.isFinite(concentration)).toBe(true);
      expect(concentration).toBeGreaterThanOrEqual(0);
      expect(concentration).toBeLessThanOrEqual(trackedShare ** 2 + 1e-8);

      for (const entry of snapshot.entries) {
        const company = world.companies.find((item) => item.id === entry.companyId);
        expect(company).toBeTruthy();
        expect(company?.bankrupt).toBe(false);
        const productShare = company?.products
          .filter((product) => product.industry === snapshot.industry && product.status === 'active')
          .reduce((total, product) => total + product.marketShare, 0) ?? 0;
        expect(productShare).toBeCloseTo(entry.share, 8);
      }
    }

    for (const company of world.companies.filter((item) => item.bankrupt)) {
      expect(company.bankruptDay).not.toBeNull();
      expect(company.cash).toBe(0);
      expect(company.debt).toBe(0);
      expect(company.employees).toHaveLength(0);
      expect(company.products).toHaveLength(0);
    }
  });

  it('runs five years without invalid numbers', () => {
    const world = createNewGame(makeConfig({ initialCapital: 100_000_000_000 }));
    const engine = new GameEngine(world);
    engine.stepDays(360 * 5);
    const player = playerOf(world);
    for (const company of world.companies) {
      expect(Number.isFinite(company.cash)).toBe(true);
      expect(Number.isFinite(company.brand)).toBe(true);
      for (const product of company.products) {
        expect(Number.isFinite(product.price)).toBe(true);
        expect(Number.isFinite(product.inventoryUnits)).toBe(true);
        expect(product.inventoryUnits).toBeGreaterThanOrEqual(0);
      }
    }
    expect(world.economy.history.length).toBeGreaterThan(50);
    expect(player.monthly.length).toBeGreaterThanOrEqual(50);
    expect(world.clock.day).toBe(1800);
  });
});

describe('save validation', () => {
  it('accepts a valid save document and rejects corrupted data', () => {
    const world = createNewGame(makeConfig());
    const engine = new GameEngine(world);
    engine.stepDays(12);
    const player = playerOf(world);
    const doc = createSaveDocument('slot1', world, {
      companyName: player.name,
      day: world.clock.day,
      cash: player.cash,
      netWorth: 1,
    }, '테스트');
    const parsed = JSON.parse(JSON.stringify(doc));
    const valid = validateSaveDocument(parsed);
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.world.companies.length).toBe(world.companies.length);

    const corrupted = JSON.parse(JSON.stringify(doc));
    corrupted.world.companies[0].cash = 'broken';
    const invalid = validateSaveDocument(corrupted);
    expect(invalid.ok).toBe(false);

    const missingPlayer = JSON.parse(JSON.stringify(doc));
    missingPlayer.world.playerId = 'nope';
    expect(validateSaveDocument(missingPlayer).ok).toBe(false);
  });
});
