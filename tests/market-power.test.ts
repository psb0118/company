import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { aiCompetitivePressure } from '../src/game/ai';
import {
  AI_VALUATION_SHARE_LIMIT,
  MAX_DOMINANT_INDUSTRIES,
  acquireCompany,
  acquisitionMarketPower,
  aiAcquisition,
  canAcquire,
} from '../src/game/ma';
import { activeProducts } from '../src/game/market';
import type { Company, FoundingConfig, IndustryId, WorldState } from '../src/types/game';

const config: FoundingConfig = {
  companyName: '시장 집중 테스트',
  ceoName: '테스트',
  logoGlyph: 'T',
  color: '#38bdf8',
  hqCity: '서울',
  industry: 'it',
  initialCapital: 500_000_000_000,
  description: '시장 집중 방지 테스트',
  strategy: 'growth',
  difficulty: 'normal',
};

function makeWorld() {
  return createNewGame(config);
}

function playerOf(world: WorldState): Company {
  const player = world.companies.find((company) => company.isPlayer);
  if (!player) throw new Error('player missing');
  return player;
}

function aiByIndustry(world: WorldState, industry: IndustryId): Company {
  const company = world.companies.find(
    (item) => !item.isPlayer && !item.bankrupt && item.industry === industry,
  );
  if (!company) throw new Error(`AI company missing for ${industry}`);
  return company;
}

function setProducts(company: Company, industries: IndustryId[]): void {
  const template = company.products.find((product) => product.status === 'active') ?? company.products[0];
  if (!template) throw new Error(`product template missing for ${company.name}`);
  company.products = industries.map((industry, index) => ({
    ...template,
    id: `${company.id}_test_${industry}_${index}`,
    industry,
    status: 'active',
    inventoryUnits: 0,
    inventoryCostBasis: 0,
    productionShare: 1,
  }));
}

function leaveActive(world: WorldState, keep: Company[]): void {
  const keepIds = new Set(keep.map((company) => company.id));
  for (const company of world.companies) {
    if (!keepIds.has(company.id)) company.bankrupt = true;
  }
}

describe('acquisition market power review', () => {
  it('allows an acquisition that leaves two dominant industries', () => {
    const world = makeWorld();
    const acquirer = playerOf(world);
    const target = aiByIndustry(world, 'auto');
    setProducts(acquirer, ['it']);
    setProducts(target, ['auto']);
    leaveActive(world, [acquirer, target]);
    acquirer.cash = 1e15;
    target.cash = 0;

    const power = acquisitionMarketPower(acquirer, target, world);
    expect(power.aiValuationShare).toBeNull();
    expect(power.dominantIndustries.map((item) => item.industry).sort()).toEqual(['auto', 'it']);
    expect(power.dominantIndustries.length).toBe(MAX_DOMINANT_INDUSTRIES);
    expect(canAcquire(acquirer, target, world).ok).toBe(true);

    const result = acquireCompany(acquirer, target, world);
    expect(result.ok).toBe(true);
    expect(target.bankrupt).toBe(true);
  });

  it('blocks an acquisition that creates a third dominant industry', () => {
    const world = makeWorld();
    const acquirer = playerOf(world);
    const target = aiByIndustry(world, 'finance');
    setProducts(acquirer, ['it', 'auto']);
    setProducts(target, ['finance']);
    leaveActive(world, [acquirer, target]);
    acquirer.cash = 1e15;
    target.cash = 0;

    const power = acquisitionMarketPower(acquirer, target, world);
    expect(power.dominantIndustries).toHaveLength(MAX_DOMINANT_INDUSTRIES + 1);
    const result = acquireCompany(acquirer, target, world);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('시장 집중 제한');
    expect(result.message).toContain('3개');
    expect(target.bankrupt).toBe(false);
  });

  it('counts the brand uplift of acquired products in market-power review', () => {
    const world = makeWorld();
    const acquirer = playerOf(world);
    const target = aiByIndustry(world, 'finance');
    const competitor = aiByIndustry(world, 'auto');
    setProducts(acquirer, ['it', 'auto']);
    setProducts(target, ['finance']);
    const referencePrice = activeProducts(target)[0]?.price ?? 1;
    setProducts(competitor, ['finance']);
    leaveActive(world, [acquirer, target, competitor]);
    for (const company of [acquirer, target, competitor]) {
      company.employees = [];
      company.facilities = [];
      company.strategy = 'growth';
      company.reputation = 50;
    }
    acquirer.brand = 99;
    acquirer.tech = 80;
    acquirer.cash = 1e15;
    target.brand = 5;
    target.tech = 70;
    target.cash = 0;
    competitor.brand = 45;
    competitor.tech = 70;
    for (const product of [...activeProducts(target), ...activeProducts(competitor)]) {
      product.quality = 85;
      product.techLevel = 70;
      product.price = referencePrice;
    }
    for (const product of activeProducts(target)) product.brand = 5;
    for (const product of activeProducts(competitor)) product.brand = 45;

    const power = acquisitionMarketPower(acquirer, target, world);
    expect(power.dominantIndustries.map((item) => item.industry).sort()).toEqual(['auto', 'finance', 'it']);
    const result = acquireCompany(acquirer, target, world);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('시장 집중 제한');
    expect(target.bankrupt).toBe(false);
  });

  it('does not count an industry below the tracked-share threshold', () => {
    const world = makeWorld();
    const acquirer = playerOf(world);
    const target = aiByIndustry(world, 'auto');
    const competitor = aiByIndustry(world, 'it');
    setProducts(acquirer, ['it']);
    setProducts(target, ['auto']);
    setProducts(competitor, ['it', 'it', 'it', 'it', 'it']);
    leaveActive(world, [acquirer, target, competitor]);
    acquirer.cash = 1e15;
    target.cash = 0;

    const power = acquisitionMarketPower(acquirer, target, world);
    expect(power.dominantIndustries.map((item) => item.industry)).toEqual(['auto']);
    expect(power.dominantIndustries.every((item) => item.share >= 0.5)).toBe(true);
    expect(canAcquire(acquirer, target, world).ok).toBe(true);
  });

  it('blocks an AI acquisition when combined valuation exceeds the limit', () => {
    const world = makeWorld();
    const acquirer = aiByIndustry(world, 'it');
    const target = aiByIndustry(world, 'auto');
    setProducts(acquirer, ['it']);
    setProducts(target, ['auto']);
    leaveActive(world, [playerOf(world), acquirer, target]);
    acquirer.cash = 1e15;
    target.cash = 0;

    const power = acquisitionMarketPower(acquirer, target, world);
    expect(power.aiValuationShare).not.toBeNull();
    expect(power.aiValuationShare ?? 0).toBeGreaterThan(AI_VALUATION_SHARE_LIMIT);
    expect(power.dominantIndustries.length).toBeLessThanOrEqual(MAX_DOMINANT_INDUSTRIES);

    const result = acquireCompany(acquirer, target, world);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('기업가치');
    expect(target.bankrupt).toBe(false);
  });

  it('skips a market-power-blocked distressed target in the AI acquisition path', () => {
    const world = makeWorld();
    const acquirer = aiByIndustry(world, 'it');
    const target = aiByIndustry(world, 'auto');
    setProducts(acquirer, ['it']);
    setProducts(target, ['auto']);
    leaveActive(world, [playerOf(world), acquirer, target]);
    acquirer.cash = 1e15;
    target.cash = -5_000_000_000;

    expect(canAcquire(acquirer, target, world).ok).toBe(false);
    aiAcquisition(world, acquirer);
    expect(target.bankrupt).toBe(false);
  });

  it('allows an AI acquisition when combined valuation stays below the limit', () => {
    const world = makeWorld();
    const acquirer = aiByIndustry(world, 'it');
    const target = aiByIndustry(world, 'auto');
    const richRival = aiByIndustry(world, 'finance');
    setProducts(acquirer, ['it']);
    setProducts(target, ['auto']);
    leaveActive(world, [playerOf(world), acquirer, target, richRival]);
    acquirer.cash = 1e14;
    richRival.cash = 1e15;
    target.cash = 0;

    const power = acquisitionMarketPower(acquirer, target, world);
    expect(power.aiValuationShare).not.toBeNull();
    expect(power.aiValuationShare ?? 1).toBeLessThan(AI_VALUATION_SHARE_LIMIT);
    expect(power.dominantIndustries.length).toBeLessThanOrEqual(MAX_DOMINANT_INDUSTRIES);

    const result = acquireCompany(acquirer, target, world);
    expect(result.ok).toBe(true);
    expect(target.bankrupt).toBe(true);
  });
});

describe('AI competitive pressure', () => {
  function setMarketSnapshot(
    world: WorldState,
    industry: IndustryId,
    entries: Array<{ company: Company; share: number }>,
  ): void {
    const totalShareTracked = entries.reduce((total, item) => total + item.share, 0);
    world.market[industry] = {
      industry,
      dailyRevenue: 1,
      totalShareTracked,
      updatedDay: world.clock.day,
      entries: entries.map(({ company, share }) => ({
        companyId: company.id,
        companyName: company.name,
        color: company.color,
        share,
        revenue: 1,
        isPlayer: company.isPlayer,
      })),
    };
  }

  it('raises pressure for a follower and leaves the leader at normal pressure', () => {
    const world = makeWorld();
    const player = playerOf(world);
    const itAIs = world.companies.filter(
      (company) => !company.isPlayer && activeProducts(company).some((product) => product.industry === 'it'),
    );
    const leader = itAIs[0];
    const follower = itAIs[1];
    if (!leader || !follower) throw new Error('IT competitors missing');
    setMarketSnapshot(world, 'it', [
      { company: leader, share: 0.7 },
      { company: follower, share: 0.3 },
    ]);

    expect(aiCompetitivePressure(world, leader)).toBe(1);
    expect(aiCompetitivePressure(world, follower)).toBe(1.2);
    expect(player).toBeTruthy();
  });

  it('counts the player as a rival when comparing industry share', () => {
    const world = makeWorld();
    const player = playerOf(world);
    const ai = world.companies.find(
      (company) => !company.isPlayer && activeProducts(company).some((product) => product.industry === 'it'),
    );
    if (!ai) throw new Error('AI competitor missing');
    setMarketSnapshot(world, 'it', [
      { company: player, share: 0.7 },
      { company: ai, share: 0.3 },
    ]);

    expect(aiCompetitivePressure(world, ai)).toBe(1.2);
  });

  it('keeps normal pressure when the company has no rival in its market', () => {
    const world = makeWorld();
    const ai = world.companies.find(
      (company) => !company.isPlayer && activeProducts(company).some((product) => product.industry === 'auto'),
    );
    if (!ai) throw new Error('AI competitor missing');
    setMarketSnapshot(world, 'auto', [{ company: ai, share: 0.4 }]);

    expect(aiCompetitivePressure(world, ai)).toBe(1);
  });
});
