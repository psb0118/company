import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { currentReferencePrice, updateEconomyDaily, updateEconomyMonthly } from '../src/game/economy';
import { maybeRunMonthlyEvent } from '../src/game/events';
import { productAttractiveness } from '../src/game/market';
import { productUnitCost } from '../src/game/finance';
import { setProductPrice } from '../src/game/actions';
import { INDUSTRIES } from '../src/game/data/industries';
import type { CyclePhase, FoundingConfig } from '../src/types/game';

const config: FoundingConfig = {
  companyName: '경제 보정 테스트',
  ceoName: '테스트',
  logoGlyph: 'T',
  color: '#38bdf8',
  hqCity: '서울',
  industry: 'it',
  initialCapital: 100_000_000_000,
  description: '경제 보정 테스트',
  strategy: 'growth',
  difficulty: 'normal',
};

function makeWorld() {
  const world = createNewGame(config);
  world.rngState = 0x51a7c0de;
  return world;
}

function runPhase(phase: CyclePhase) {
  const world = makeWorld();
  const economy = world.economy;
  economy.cycle = phase;
  economy.cycleMonthsLeft = 999;
  economy.gdpGrowth = 2.8;
  economy.interestRate = 3.25;
  economy.inflation = 2.4;
  economy.unemployment = 3.6;
  economy.consumerConfidence = 58;
  economy.commodityIndex = 1;
  economy.exchangeRate = 1320;
  world.rngState = 0x51a7c0de;
  for (let day = 0; day < 180; day += 1) updateEconomyDaily(world);
  return { ...economy };
}

describe('economy calibration', () => {
  it('moves cycle phases in order and keeps each phase duration within 6 to 15 months', () => {
    const world = makeWorld();
    world.economy.cycle = 'expansion';
    world.economy.cycleMonthsLeft = 1;
    const expected: CyclePhase[] = ['peak', 'recession', 'trough', 'expansion'];
    for (const phase of expected) {
      world.economy.cycleMonthsLeft = 1;
      updateEconomyMonthly(world);
      expect(world.economy.cycle).toBe(phase);
      expect(world.economy.cycleMonthsLeft).toBeGreaterThanOrEqual(6);
      expect(world.economy.cycleMonthsLeft).toBeLessThanOrEqual(15);
    }
  });

  it('keeps GDP, confidence, unemployment and inflation aligned with the active cycle phase', () => {
    const expansion = runPhase('expansion');
    const peak = runPhase('peak');
    const recession = runPhase('recession');
    const trough = runPhase('trough');

    expect(peak.gdpGrowth).toBeGreaterThan(expansion.gdpGrowth);
    expect(expansion.gdpGrowth).toBeGreaterThan(0);
    expect(recession.gdpGrowth).toBeLessThan(0);
    expect(trough.gdpGrowth).toBeLessThan(0);
    expect(trough.gdpGrowth).toBeGreaterThan(recession.gdpGrowth);

    expect(peak.consumerConfidence).toBeGreaterThan(expansion.consumerConfidence);
    expect(expansion.consumerConfidence).toBeGreaterThan(recession.consumerConfidence);
    expect(recession.consumerConfidence).toBeGreaterThan(trough.consumerConfidence);

    expect(recession.unemployment).toBeGreaterThan(expansion.unemployment);
    expect(recession.unemployment).toBeGreaterThan(peak.unemployment);
    expect(peak.inflation).toBeGreaterThan(recession.inflation);
  });

  it('compounds average and product sale prices with monthly inflation instead of resetting them', () => {
    const world = makeWorld();
    const referencePrice = INDUSTRIES.it.referencePrice;
    const player = world.companies.find((company) => company.isPlayer);
    if (!player) throw new Error('player missing');
    const product = player.products.find((item) => item.status === 'active');
    if (!product) throw new Error('active product missing');
    const initialProductPrice = product.price;
    world.economy.inflation = 2.4;
    const initialPriceLevel = world.economy.priceLevel;
    expect(initialPriceLevel).toBe(1);

    updateEconomyMonthly(world);
    const monthlyFactor = Math.pow(1.024, 1 / 12);
    expect(world.economy.priceLevel).toBeCloseTo(initialPriceLevel * monthlyFactor, 10);
    expect(product.price / initialProductPrice).toBeCloseTo(monthlyFactor, 10);
    expect(currentReferencePrice(world, 'it') / referencePrice).toBeCloseTo(world.economy.priceLevel, 10);
    expect(world.industries.it.avgPrice).toBeGreaterThanOrEqual(referencePrice * world.economy.priceLevel * 0.985);
    expect(world.industries.it.avgPrice).toBeLessThanOrEqual(referencePrice * world.economy.priceLevel * 1.015);

    for (let month = 1; month < 120; month += 1) updateEconomyMonthly(world);
    const tenYearFactor = Math.pow(1.024, 10);
    expect(world.economy.priceLevel).toBeCloseTo(tenYearFactor, 8);
    expect(world.economy.priceLevel).toBeGreaterThan(1.25);
    expect(product.price / initialProductPrice).toBeCloseTo(tenYearFactor, 8);
    expect(currentReferencePrice(world, 'it') / referencePrice).toBeCloseTo(tenYearFactor, 8);
    expect(world.industries.it.avgPrice).toBeGreaterThanOrEqual(referencePrice * world.economy.priceLevel * 0.985);
    expect(world.industries.it.avgPrice).toBeLessThanOrEqual(referencePrice * world.economy.priceLevel * 1.015);
  });

  it('connects price ranges, demand price ratios and unit costs to the current price level', () => {
    const world = makeWorld();
    const player = world.companies.find((company) => company.isPlayer);
    if (!player) throw new Error('player missing');
    const product = player.products.find((item) => item.status === 'active');
    if (!product) throw new Error('active product missing');
    const referencePrice = INDUSTRIES[product.industry].referencePrice;

    world.economy.priceLevel = 2;
    product.price = Math.round(referencePrice * 2);
    const doubleAttractiveness = productAttractiveness(world, player, product);
    const doubleCost = productUnitCost(player, product, world);
    expect(currentReferencePrice(world, product.industry)).toBeCloseTo(referencePrice * 2, 6);

    world.economy.priceLevel = 1;
    product.price = referencePrice;
    const baseAttractiveness = productAttractiveness(world, player, product);
    const baseCost = productUnitCost(player, product, world);
    expect(doubleAttractiveness).toBeCloseTo(baseAttractiveness, 8);
    expect(doubleCost).toBeCloseTo(baseCost * 2, 6);

    world.economy.priceLevel = 2;
    const accepted = setProductPrice(world, product.id, Math.round(referencePrice * 4));
    expect(accepted.ok).toBe(true);
    const rejected = setProductPrice(world, product.id, Math.round(referencePrice * 5.22));
    expect(rejected.ok).toBe(false);
    expect(rejected.message).toContain('45%~260%');
  });

  it('triggers the rate-hike event only when inflation is above 2.5%', () => {
    const world = makeWorld();
    const findRateHikeState = (inflation: number) => {
      for (let state = 1; state <= 10_000; state += 1) {
        world.news = [];
        world.effects = [];
        world.economy.gdpGrowth = 3;
        world.economy.interestRate = 3;
        world.economy.inflation = inflation;
        world.rngState = state;
        maybeRunMonthlyEvent(world);
        if (world.news.some((item) => item.title === '중앙은행 기준금리 인상')) return state;
      }
      return null;
    };

    const aboveThresholdState = findRateHikeState(2.51);
    expect(aboveThresholdState).not.toBeNull();

    world.news = [];
    world.effects = [];
    world.economy.gdpGrowth = 3;
    world.economy.interestRate = 3;
    world.economy.inflation = 2.5;
    world.rngState = aboveThresholdState ?? 1;
    maybeRunMonthlyEvent(world);
    expect(world.news.some((item) => item.title === '중앙은행 기준금리 인상')).toBe(false);
  });
});
