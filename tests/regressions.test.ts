import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { GameEngine, reconcileWorld } from '../src/game/engine';
import { annualInterest, equityValue, loanInterestRate, totalAssets, totalLiabilities } from '../src/game/finance';
import { industryGrowthRate, updateEconomyMonthly } from '../src/game/economy';
import { INDUSTRIES } from '../src/game/data/industries';
import { sellProducts } from '../src/game/production';
import { acquireCompany } from '../src/game/ma';
import { allocatePosition } from '../src/game/city';
import { discontinueProduct } from '../src/game/actions';
import { addCash } from '../src/game/finance';
import type { Facility } from '../src/types/game';

function makeWorld() {
  return createNewGame({
    companyName: '회귀테스트',
    ceoName: '테스트',
    logoGlyph: 'T',
    color: '#38bdf8',
    hqCity: '서울',
    industry: 'it',
    initialCapital: 500_000_000_000,
    description: '회귀 테스트',
    strategy: 'growth',
    difficulty: 'normal',
  });
}

function playerOf(world: ReturnType<typeof makeWorld>) {
  const player = world.companies.find((company) => company.isPlayer);
  if (!player) throw new Error('player missing');
  return player;
}

function ledgerSum(company: ReturnType<typeof playerOf>) {
  return company.ledger.reduce((total, entry) => total + entry.amount, 0);
}

describe('financial unit consistency', () => {
  it('scales central bank rate changes as percentage points', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.creditRating = 'AAA';
    const initial = loanInterestRate(player, world);
    world.economy.interestRate += 1;
    expect(loanInterestRate(player, world) - initial).toBeCloseTo(0.003, 8);
  });

  it('scales inflation premium as a percentage-point contribution', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.creditRating = 'AAA';
    const initial = loanInterestRate(player, world);
    world.economy.inflation += 1;
    expect(loanInterestRate(player, world) - initial).toBeCloseTo(0.0025, 8);
  });

  it('keeps lower credit ratings more expensive', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.creditRating = 'AAA';
    const aaa = loanInterestRate(player, world);
    player.creditRating = 'CCC';
    const ccc = loanInterestRate(player, world);
    expect(ccc).toBeGreaterThan(aaa);
  });

  it('counts negative cash as an overdraft liability', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.cash = -10_000_000_000;
    player.debt = 25_000_000_000;
    expect(totalLiabilities(player)).toBe(35_000_000_000);
    expect(equityValue(player, world)).toBeCloseTo(totalAssets(player, world) - 35_000_000_000, 0);
  });

  it('keeps monthly balance sheet totals reconciled with overdraft liabilities', () => {
    const world = makeWorld();
    const player = playerOf(world);
    addCash(player, -600_000_000_000, 'other', '마이너스 현금 테스트', world.clock.day);
    const engine = new GameEngine(world);
    engine.stepDays(30);
    const report = player.monthly[0];
    expect(report).toBeTruthy();
    expect(report.debtEnd).toBeGreaterThan(player.debt);
    expect(report.equityEnd).toBeCloseTo(report.assetsEnd - report.debtEnd, 0);
  });

  it('includes active policy effects in existing annual interest', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.loans = [{
      id: 'loan-test',
      principal: 10_000_000_000,
      balance: 10_000_000_000,
      rateAnnual: 0.06,
      takenDay: 0,
      termMonths: 60,
    }];
    world.effects.push({
      id: 'rate-effect',
      label: '금리 인상',
      daysLeft: 20,
      demandMultiplier: 1,
      costMultiplier: 1,
      productionMultiplier: 1,
      interestDelta: 0.003,
    });
    expect(annualInterest(player, world)).toBeCloseTo(630_000_000, 2);
    world.effects[0].interestDelta = -0.002;
    expect(annualInterest(player, world)).toBeCloseTo(580_000_000, 2);
  });
});

describe('economy and event regression', () => {
  it('calculates nominal industry growth from GDP and inflation as decimal rates', () => {
    expect(industryGrowthRate(2.8, 2.4, 1)).toBeCloseTo(1.028 * 1.024 - 1, 10);
    expect(industryGrowthRate(2.8, 2.4, 1.35)).toBeCloseTo((1.028 * 1.024 - 1) * 1.35, 10);
    expect(industryGrowthRate(-1.4, 1, 1)).toBeLessThan(0);

    const world = makeWorld();
    world.economy.gdpGrowth = 2.8;
    world.economy.inflation = 2.4;
    updateEconomyMonthly(world);
    for (const industry of Object.values(world.industries)) {
      const expected = industryGrowthRate(2.8, 2.4, INDUSTRIES[industry.id].growthBeta);
      expect(industry.growthRate).toBeGreaterThan(-0.03);
      expect(industry.growthRate).toBeLessThan(0.1);
      expect(Math.abs(industry.growthRate - expected)).toBeLessThanOrEqual(0.0160001);
    }
  });

  it('does not compound market size again at monthly close', () => {
    const world = makeWorld();
    const before = world.industries.it.marketSize;
    updateEconomyMonthly(world);
    expect(world.industries.it.marketSize).toBe(before);
  });

  it('applies an existing interest effect before reducing its remaining duration', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.loans = [{
      id: 'loan-test',
      principal: 10_000_000_000,
      balance: 10_000_000_000,
      rateAnnual: 0.06,
      takenDay: 0,
      termMonths: 60,
    }];
    world.effects.push({
      id: 'rate-effect',
      label: '금리 인상',
      daysLeft: 240,
      demandMultiplier: 1,
      costMultiplier: 1,
      productionMultiplier: 1,
      interestDelta: 0.003,
    });
    const engine = new GameEngine(world);
    engine.stepDays(1);
    expect(player.currentMonth.interest).toBeCloseTo(10_000_000_000 * 0.063 / 360, 4);
    expect(world.effects.find((effect) => effect.id === 'rate-effect')?.daysLeft).toBe(239);
    engine.stepDays(239);
    expect(world.effects.some((effect) => effect.id === 'rate-effect')).toBe(false);
  });

  it('keeps monthly average price between daily simulation steps', () => {
    const world = makeWorld();
    const engine = new GameEngine(world);
    engine.stepDays(30);
    const price = world.industries.it.avgPrice;
    engine.stepDays(1);
    expect(world.industries.it.avgPrice).toBe(price);
  });

  it('applies industry market growth only through daily compounding', () => {
    const world = makeWorld();
    const engine = new GameEngine(world);
    const state = world.industries.it;
    state.growthRate = 0.12;
    const initial = state.marketSize;
    engine.stepDays(30);
    expect(state.marketSize).toBeCloseTo(initial * Math.pow(1 + 0.12, 30 / 360), 0);
  });
});

describe('inventory cost basis regression', () => {
  it('recognizes historical inventory cost rather than current production cost', () => {
    const world = makeWorld();
    const player = playerOf(world);
    const product = player.products.find((item) => item.status === 'active');
    if (!product) throw new Error('active product missing');
    product.inventoryUnits = 10;
    product.inventoryCostBasis = 1_000;
    product.dailyDemand = 5;
    product.price = 100;
    player.currentMonth.cogs = 0;
    const result = sellProducts(player, world);
    expect(result.unitsSold).toBe(5);
    expect(player.currentMonth.cogs).toBeCloseTo(500, 6);
    expect(product.inventoryCostBasis).toBeCloseTo(500, 6);
    expect(product.inventoryUnits).toBe(5);
  });

  it('migrates old saves by initializing inventory cost basis once', () => {
    const world = makeWorld();
    const player = playerOf(world);
    const product = player.products.find((item) => item.status === 'active');
    if (!product) throw new Error('active product missing');
    product.inventoryUnits = 12;
    delete product.inventoryCostBasis;
    reconcileWorld(world);
    const migratedProduct = player.products.find((item) => item.id === product.id);
    expect(migratedProduct?.inventoryCostBasis).toBeGreaterThan(0);
    const migrated = migratedProduct?.inventoryCostBasis;
    reconcileWorld(world);
    expect(player.products.find((item) => item.id === product.id)?.inventoryCostBasis).toBe(migrated);
  });

  it('clears carrying value when the player discontinues a product', () => {
    const world = makeWorld();
    const player = playerOf(world);
    const product = player.products[0];
    player.products.push({ ...product, id: 'second-product', inventoryUnits: 0, inventoryCostBasis: 0 });
    product.inventoryUnits = 10;
    product.inventoryCostBasis = 1_000;
    const result = discontinueProduct(world, product.id);
    expect(result.ok).toBe(true);
    expect(product.inventoryUnits).toBe(0);
    expect(product.inventoryCostBasis).toBe(0);
    expect(player.currentMonth.other).toBeCloseTo(650, 6);
  });
});

describe('corporate acquisition and city layout regression', () => {
  it('records both acquisition payment and transferred cash in the ledger', () => {
    const world = makeWorld();
    const acquirer = playerOf(world);
    const target = world.companies.find((company) => !company.isPlayer && !company.bankrupt);
    if (!target) throw new Error('AI target missing');
    addCash(acquirer, 1_000_000_000_000_000, 'grant', '인수 테스트 자금', world.clock.day);
    target.cash = 5_000_000_000;
    const targetProduct = target.products.find((product) => product.status === 'active');
    if (!targetProduct) throw new Error('target product missing');
    targetProduct.inventoryUnits = 10;
    targetProduct.inventoryCostBasis = 1_000_000_000;
    const beforeCash = acquirer.cash;
    const beforeLedger = ledgerSum(acquirer);
    const result = acquireCompany(acquirer, target, world);
    expect(result.ok).toBe(true);
    expect(acquirer.cash - beforeCash).toBeCloseTo(ledgerSum(acquirer) - beforeLedger, 0);
    const acquiredProduct = acquirer.products.find((product) => product.name === targetProduct.name);
    expect(acquiredProduct?.inventoryUnits).toBe(10);
    expect(acquiredProduct?.inventoryCostBasis).toBe(1_000_000_000);
    expect(target.bankrupt).toBe(true);

    const secondTarget = world.companies.find(
      (company) => !company.isPlayer && !company.bankrupt && company.id !== target.id,
    );
    if (!secondTarget) throw new Error('second AI target missing');
    secondTarget.cash = -3_000_000_000;
    const cashBeforeNegativeTarget = acquirer.cash;
    const ledgerBeforeNegativeTarget = ledgerSum(acquirer);
    const negativeCashAcquisition = acquireCompany(acquirer, secondTarget, world);
    expect(negativeCashAcquisition.ok).toBe(true);
    expect(acquirer.cash - cashBeforeNegativeTarget).toBeCloseTo(
      ledgerSum(acquirer) - ledgerBeforeNegativeTarget,
      0,
    );
  });

  it('allocates unique positions beyond the original 81 plots', () => {
    const world = makeWorld();
    const player = playerOf(world);
    const positions = new Set<string>();
    for (let index = 0; index < 120; index += 1) {
      const position = allocatePosition(world);
      const key = `${position.x}:${position.z}`;
      expect(positions.has(key)).toBe(false);
      positions.add(key);
      const facility: Facility = {
        id: `plot-${index}`,
        type: 'office',
        name: `테스트 시설 ${index}`,
        level: 1,
        constructionDaysLeft: 0,
        builtDay: 0,
        x: position.x,
        z: position.z,
      };
      player.facilities.push(facility);
    }
    expect(positions.size).toBe(120);
  });
});
