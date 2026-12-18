import type { Company, Employee, IndustryId, WorldState } from '../types/game';
import { INDUSTRY_IDS } from './constants';
import { managementCapacity } from './employees';
import { addCash, productUnitCost, syncDebt, valuationOf } from './finance';
import { activeProducts, productAttractiveness } from './market';
import { addNews } from './news';
import { clamp, makeId } from './rng';

export const MARKET_POWER_SHARE_THRESHOLD = 0.5;
export const MAX_DOMINANT_INDUSTRIES = 2;
export const AI_VALUATION_SHARE_LIMIT = 0.45;

export interface AcquisitionMarketPower {
  dominantIndustries: Array<{ industry: IndustryId; share: number }>;
  aiValuationShare: number | null;
}

function companyIndustryWeights(world: WorldState, company: Company): Map<IndustryId, number> {
  const weights = new Map<IndustryId, number>();
  for (const product of activeProducts(company)) {
    let demandMultiplier = 1;
    for (const effect of world.effects) {
      if (effect.companyId && effect.companyId !== company.id) continue;
      if (effect.industry && effect.industry !== product.industry) continue;
      demandMultiplier *= effect.demandMultiplier;
    }
    const weight = productAttractiveness(world, company, product) * demandMultiplier;
    weights.set(product.industry, (weights.get(product.industry) ?? 0) + weight);
  }
  return weights;
}

/** Mirrors the brand and technology transfer in acquireCompany without mutating the world. */
function acquisitionPreviewCompany(acquirer: Company, target: Company): Company {
  if (acquirer.id === target.id) return acquirer;
  const transferredProducts = target.products
    .filter((product) => product.status === 'active')
    .map((product) => ({
      ...product,
      brand: acquirer.brand * 0.7 + product.brand * 0.3,
    }));
  return {
    ...acquirer,
    brand: clamp(acquirer.brand + Math.min(4, target.brand * 0.12), 0, 99),
    tech: clamp(acquirer.tech * 0.75 + target.tech * 0.25, 0, 100),
    products: [...acquirer.products, ...transferredProducts],
  };
}

/** Estimates post-acquisition industry shares and global AI valuation share before a deal. */
export function acquisitionMarketPower(
  acquirer: Company,
  target: Company,
  world: WorldState,
): AcquisitionMarketPower {
  const preview = acquisitionPreviewCompany(acquirer, target);
  const totals = new Map<IndustryId, number>();
  const addWeights = (weights: Map<IndustryId, number>) => {
    for (const [industry, weight] of weights) {
      totals.set(industry, (totals.get(industry) ?? 0) + weight);
    }
  };
  for (const company of world.companies) {
    if (company.bankrupt || company.id === acquirer.id || company.id === target.id) continue;
    addWeights(companyIndustryWeights(world, company));
  }
  const acquirerWeights = companyIndustryWeights(world, preview);
  addWeights(acquirerWeights);
  const dominantIndustries: Array<{ industry: IndustryId; share: number }> = [];
  for (const industry of INDUSTRY_IDS) {
    const total = totals.get(industry) ?? 0;
    if (total <= 0) continue;
    const share = (acquirerWeights.get(industry) ?? 0) / total;
    if (share >= MARKET_POWER_SHARE_THRESHOLD) dominantIndustries.push({ industry, share });
  }

  let aiValuationShare: number | null = null;
  if (!acquirer.isPlayer) {
    const activeAI = world.companies.filter((company) => !company.isPlayer && !company.bankrupt);
    const totalValuation = activeAI.reduce((total, company) => total + Math.max(0, valuationOf(company, world)), 0);
    if (totalValuation > 0) {
      const combinedValuation =
        Math.max(0, valuationOf(acquirer, world)) + Math.max(0, valuationOf(target, world));
      aiValuationShare = combinedValuation / totalValuation;
    }
  }

  return { dominantIndustries, aiValuationShare };
}

export function acquisitionPrice(target: Company, world: WorldState): number {
  return Math.round(Math.max(valuationOf(target, world) * 1.15, target.debt * 1.05));
}

export function canAcquire(acquirer: Company, target: Company, world: WorldState): { ok: boolean; reason?: string } {
  if (acquirer.bankrupt) return { ok: false, reason: '파산한 기업은 인수할 수 없습니다.' };
  if (target.isPlayer) return { ok: false, reason: '플레이어 기업은 인수할 수 없습니다.' };
  if (target.bankrupt) return { ok: false, reason: '이미 파산한 기업입니다.' };
  if (acquirer.id === target.id) return { ok: false, reason: '자기 자신을 인수할 수 없습니다.' };
  const price = acquisitionPrice(target, world);
  const inheritedOverdraft = Math.max(0, -target.cash);
  if (acquirer.cash < price + inheritedOverdraft) {
    return { ok: false, reason: `인수 대금과 승계 당좌차월을 감당할 현금이 부족합니다. 필요: ${((price + inheritedOverdraft) / 1e8).toFixed(0)}억원` };
  }
  const power = acquisitionMarketPower(acquirer, target, world);
  if (power.dominantIndustries.length > MAX_DOMINANT_INDUSTRIES) {
    return {
      ok: false,
      reason: `시장 집중 제한: 인수 후 게임 내 점유율 50% 이상인 산업이 ${power.dominantIndustries.length}개가 됩니다. (최대 ${MAX_DOMINANT_INDUSTRIES}개)`,
    };
  }
  if (power.aiValuationShare !== null && power.aiValuationShare > AI_VALUATION_SHARE_LIMIT) {
    return {
      ok: false,
      reason: `시장 집중 제한: 인수 후 AI 기업가치 비중이 ${(power.aiValuationShare * 100).toFixed(1)}%로 45%를 넘습니다.`,
    };
  }
  return { ok: true };
}

export function acquireCompany(acquirer: Company, target: Company, world: WorldState): { ok: boolean; message: string } {
  const check = canAcquire(acquirer, target, world);
  if (!check.ok) return { ok: false, message: check.reason ?? '인수할 수 없습니다.' };
  const price = acquisitionPrice(target, world);
  addCash(acquirer, -price, 'acquisition', `${target.name} 인수 대금`, world.clock.day);

  // Debt is assumed by the acquirer.
  if (target.debt > 0) {
    acquirer.loans.push({
      id: makeId('loan'),
      principal: target.debt,
      balance: target.debt,
      rateAnnual: 0.065,
      takenDay: world.clock.day,
      termMonths: 60,
    });
  }

  const capacity = managementCapacity(acquirer);
  const accepted = target.employees
    .slice()
    .sort((a, b) => b.skill - a.skill)
    .slice(0, Math.max(0, capacity - acquirer.employees.length))
    .map<Employee>((employee) => ({
      ...employee,
      id: makeId('emp'),
      satisfaction: clamp(employee.satisfaction - 8, 10, 100),
    }));
  acquirer.employees = [...acquirer.employees, ...accepted];

  for (const product of target.products) {
    if (product.status !== 'active') continue;
    acquirer.products.push({
      ...product,
      id: makeId('prod'),
      brand: acquirer.brand * 0.7 + product.brand * 0.3,
      productionShare: 1,
      inventoryUnits: Math.max(0, product.inventoryUnits),
      inventoryCostBasis: Number.isFinite(product.inventoryCostBasis)
        ? Math.max(0, product.inventoryCostBasis ?? 0)
        : Math.max(0, product.inventoryUnits) * productUnitCost(target, product, world),
      soldUnits: 0,
      revenueTotal: 0,
      costTotal: 0,
      launchedDay: world.clock.day,
    });
  }

  acquirer.facilities = [...acquirer.facilities, ...target.facilities];
  if (target.cash !== 0) {
    addCash(acquirer, target.cash, 'acquisition', `${target.name} 인수 현금 승계`, world.clock.day);
  }
  acquirer.patents += target.patents;
  acquirer.tech = clamp(acquirer.tech * 0.75 + target.tech * 0.25, 0, 100);
  acquirer.brand = clamp(acquirer.brand + Math.min(4, target.brand * 0.12), 0, 99);
  syncDebt(acquirer);

  target.bankrupt = true;
  target.bankruptDay = world.clock.day;
  target.products = [];
  target.facilities = [];
  target.employees = [];
  target.loans = [];
  target.debt = 0;
  target.cash = 0;
  target.marketingBudgetMonthly = 0;
  target.research = [];

  addNews(
    world,
    'market',
    `${acquirer.name}, ${target.name} 인수 완료`,
    `인수 금액 ${(price / 1e8).toFixed(0)}억원. ${accepted.length}명의 인력과 사업 자산을 승계했습니다.`,
    3,
  );
  return { ok: true, message: `${target.name}을(를) ${(price / 1e8).toFixed(0)}억원에 인수했습니다.` };
}

/** AI competitor buys a distressed rival. */
export function aiAcquisition(world: WorldState, acquirer: Company): void {
  const candidates = world.companies.filter(
    (company) =>
      !company.isPlayer &&
      !company.bankrupt &&
      company.id !== acquirer.id &&
      company.cash < 0 &&
      acquisitionPrice(company, world) < acquirer.cash * 0.8 &&
      canAcquire(acquirer, company, world).ok,
  );
  if (candidates.length === 0) return;
  const target = candidates.sort((a, b) => valuationOf(a, world) - valuationOf(b, world))[0];
  acquireCompany(acquirer, target, world);
}
