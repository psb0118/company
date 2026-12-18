import type { Company, IndustryId, MarketEntry, MarketSnapshot, Product, WorldState } from '../types/game';
import { INDUSTRY_IDS } from './constants';
import { INDUSTRIES } from './data/industries';
import { clamp, industryDemandModifier } from './rng';
import { departmentEffect } from './employees';
import { currentReferencePrice } from './economy';

const OTHERS_WEIGHT: Record<IndustryId, number> = {
  it: 3000,
  auto: 5200,
  finance: 6500,
  bio: 2400,
  retail: 8200,
  energy: 7000,
  manufacturing: 4000,
  construction: 4800,
  media: 2700,
  logistics: 3600,
};

export function activeProducts(company: Company): Product[] {
  return company.products.filter((product) => product.status === 'active');
}

export function productAttractiveness(world: WorldState, company: Company, product: Product): number {
  const industry = INDUSTRIES[product.industry];
  if (!industry) return 0;
  const effectiveBrand = product.brand * 0.45 + company.brand * 0.55;
  const effectiveTech = product.techLevel * 0.6 + company.tech * 0.4;
  const priceRatio = clamp(product.price / currentReferencePrice(world, product.industry), 0.35, 2.8);
  const qualityFactor = Math.pow(clamp(product.quality, 5, 100) / 50, 1.35);
  const brandFactor = Math.pow(clamp(effectiveBrand, 2, 100) / 50, 1.15);
  const techFactor = Math.pow(clamp(effectiveTech, 2, 100) / 50, 0.8);
  const salesEffect = departmentEffect(company, 'sales');
  const officeLevels = company.facilities
    .filter((facility) => facility.type === 'office' && facility.constructionDaysLeft === 0)
    .reduce((total, facility) => total + facility.level, 0);
  const branchLevels = company.facilities
    .filter((facility) => facility.type === 'branch' && facility.constructionDaysLeft === 0)
    .reduce((total, facility) => total + facility.level, 0);
  const distribution =
    0.78 + salesEffect * 0.28 + departmentEffect(company, 'strategy') * 0.05 + officeLevels * 0.012 + branchLevels * 0.045;
  const reputation = 0.85 + clamp(company.reputation, 0, 100) / 500;
  const strategyMultiplier: Record<Company['strategy'], number> = {
    growth: 1.05,
    brand: 1.06,
    innovation: 1.02,
    profit: 1.0,
    cost: 0.97,
  };
  return (
    (qualityFactor * brandFactor * techFactor * distribution * reputation * strategyMultiplier[company.strategy]) /
    Math.pow(priceRatio, industry.priceElasticity)
  );
}

export function industryDemandRevenue(world: WorldState, industry: IndustryId): number {
  const state = world.industries[industry];
  return (state.marketSize / 360) * industryDemandModifier(industry, world);
}

export interface MarketComputation {
  industry: IndustryId;
  dailyRevenue: number;
  totalWeight: number;
  weights: Map<string, number>;
}

/** Computes every active product's daily demand and share of the industry. */
export function recomputeMarket(world: WorldState): void {
  const market = {} as Record<IndustryId, MarketSnapshot>;
  const computations: MarketComputation[] = [];

  for (const industryId of INDUSTRY_IDS) {
    const dailyRevenue = industryDemandRevenue(world, industryId);
    const weights = new Map<string, number>();
    const companyWeights = new Map<string, number>();
    let totalWeight = 0;

    for (const company of world.companies) {
      if (company.bankrupt) continue;
      let companyDemand = 1;
      for (const effect of world.effects) {
        if (effect.companyId && effect.companyId !== company.id) continue;
        if (effect.industry && effect.industry !== industryId) continue;
        companyDemand *= effect.demandMultiplier;
      }
      for (const product of activeProducts(company)) {
        if (product.industry !== industryId) continue;
        const weight = productAttractiveness(world, company, product) * companyDemand;
        weights.set(product.id, weight);
        companyWeights.set(company.id, (companyWeights.get(company.id) ?? 0) + weight);
        totalWeight += weight;
      }
    }

    const denominator = totalWeight + OTHERS_WEIGHT[industryId];
    const entries: MarketEntry[] = [];
    let trackedRevenue = 0;
    let trackedShare = 0;

    for (const company of world.companies) {
      const weight = companyWeights.get(company.id) ?? 0;
      if (weight <= 0) continue;
      const share = weight / denominator;
      const revenue = dailyRevenue * share;
      trackedRevenue += revenue;
      trackedShare += share;
      entries.push({
        companyId: company.id,
        companyName: company.name,
        color: company.color,
        share,
        revenue,
        isPlayer: company.isPlayer,
      });
    }

    entries.sort((a, b) => b.share - a.share);
    market[industryId] = {
      industry: industryId,
      dailyRevenue,
      totalShareTracked: trackedShare,
      entries,
      updatedDay: world.clock.day,
    };
    computations.push({ industry: industryId, dailyRevenue, totalWeight, weights });
  }

  for (const company of world.companies) {
    if (company.bankrupt) continue;
    for (const product of company.products) {
      const computation = computations.find((item) => item.industry === product.industry);
      if (!computation) {
        product.dailyDemand = 0;
        product.marketShare = 0;
        product.relativeShare = 0;
        continue;
      }
      const industry = INDUSTRIES[product.industry];
      const weight = product.status === 'active' ? computation.weights.get(product.id) ?? 0 : 0;
      const denominator = computation.totalWeight + OTHERS_WEIGHT[product.industry];
      const share = denominator > 0 ? weight / denominator : 0;
      const dailyRevenue = computation.dailyRevenue * share;
      product.marketShare = share;
      product.relativeShare = computation.totalWeight > 0 ? weight / computation.totalWeight : 0;
      product.dailyDemand = product.price > 0 ? dailyRevenue / product.price : 0;
      void industry;
    }
  }

  world.market = market;
}

export function companyIndustryShare(world: WorldState, company: Company, industry: IndustryId): number {
  const snapshot = world.market[industry];
  if (!snapshot) return 0;
  const entry = snapshot.entries.find((item) => item.companyId === company.id);
  return entry?.share ?? 0;
}

/** Herfindahl-style concentration among tracked companies, normalized to their combined share. */
export function industryMarketConcentration(world: WorldState, industry: IndustryId): number {
  const snapshot = world.market[industry];
  if (!snapshot || snapshot.totalShareTracked <= 0) return 0;
  return snapshot.entries.reduce((total, entry) => {
    const relativeShare = entry.share / snapshot.totalShareTracked;
    return total + relativeShare ** 2;
  }, 0);
}

export function companyRelativeShare(world: WorldState, company: Company, industry: IndustryId): number {
  const snapshot = world.market[industry];
  if (!snapshot || snapshot.totalShareTracked <= 0) return 0;
  const entry = snapshot.entries.find((item) => item.companyId === company.id);
  return (entry?.share ?? 0) / snapshot.totalShareTracked;
}

export function industryRanking(world: WorldState, industry: IndustryId): MarketEntry[] {
  return world.market[industry]?.entries ?? [];
}

export function totalMarketRevenue(world: WorldState): number {
  return INDUSTRY_IDS.reduce((total, id) => total + (world.market[id]?.dailyRevenue ?? 0), 0);
}

export function averageMarketPrice(world: WorldState, industry: IndustryId): number {
  return world.industries[industry].avgPrice;
}
