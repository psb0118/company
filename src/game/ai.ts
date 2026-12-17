import type { Company, DepartmentId, IndustryId, WorldState } from '../types/game';
import { DEPARTMENT_META, INDUSTRY_IDS } from './constants';
import { INDUSTRIES } from './data/industries';
import { activeProducts, companyRelativeShare } from './market';
import { departmentEffect, makeEmployee, managementCapacity, payrollMonthly, totalMonthlySalary } from './employees';
import { borrowingLimit, productUnitCost, takeLoanFor, valuationOf, valuationOf as companyValuation } from './finance';
import { productionCapacityValue } from './production';
import { buildFacility, facilitiesOf, facilityBuildCost, upgradeFacility } from './city';
import { activeResearch, createProduct, startResearch } from './research';
import { acquireCompany, aiAcquisition, canAcquire } from './ma';
import { addCash } from './finance';
import { addNews } from './news';
import { clamp, pick, rand, randRange } from './rng';

const RESEARCH_TYPES = ['product', 'process', 'quality', 'cost', 'patent', 'innovation'] as const;

function monthlyRevenue(company: Company): number {
  return activeProducts(company).reduce((total, product) => total + product.dailyDemand * product.price * 30, 0);
}

function distress(company: Company): boolean {
  return company.cash < 0 || (company.lastMonthlyNetIncome < 0 && company.cash < monthlyRevenue(company) * 0.2);
}

function ensureStaffing(world: WorldState, company: Company): void {
  const wanted = Math.min(managementCapacity(company), 28 + company.facilities.length * 3);
  if (company.employees.length < wanted && company.cash > payrollMonthly(company) * 2) {
    const gaps = (Object.keys(DEPARTMENT_META) as DepartmentId[]).sort(
      (a, b) => departmentEffect(company, a) - departmentEffect(company, b),
    );
    const department = gaps[0] ?? 'production';
    const hireCount = company.cash > payrollMonthly(company) * 8 ? 2 : 1;
    for (let i = 0; i < hireCount; i += 1) {
      company.employees.push(makeEmployee(world, company, department));
    }
  } else if (company.cash < 0 && company.employees.length > 8 && rand(world) < 0.6) {
    const layoffs = Math.max(1, Math.floor(company.employees.length * 0.08));
    const sorted = company.employees.slice().sort((a, b) => a.satisfaction - b.satisfaction);
    for (let i = 0; i < layoffs; i += 1) {
      const person = sorted[i];
      if (!person) break;
      addCash(company, -person.salaryMonthly * 1.5, 'other', `${person.name} 명예퇴직`, world.clock.day);
      company.employees = company.employees.filter((employee) => employee.id !== person.id);
    }
  }
}

function adjustPrices(world: WorldState, company: Company): void {
  const profile = company.ai;
  if (!profile) return;
  for (const product of activeProducts(company)) {
    const industry = INDUSTRIES[product.industry];
    const inventoryDays = product.inventoryUnits / Math.max(1, product.dailyDemand);
    const stockout = product.lostUnits / Math.max(1, product.dailyDemand);
    const unitCost = productUnitCost(company, product, world);
    let change = 0;
    if (inventoryDays > 45) change -= 0.035;
    else if (inventoryDays > 25) change -= 0.015;
    if (stockout > 0.12 && inventoryDays < 10) change += 0.025;
    if (profile.personality === 'aggressive') change -= 0.004;
    if (profile.personality === 'frugal') change += 0.004;
    const minPrice = Math.max(unitCost * 1.08, industry.referencePrice * 0.62);
    const maxPrice = industry.referencePrice * 1.9;
    product.price = clamp(product.price * (1 + change), minPrice, maxPrice);
  }
}

function adjustMarketing(world: WorldState, company: Company): void {
  const profile = company.ai;
  if (!profile) return;
  const revenue = monthlyRevenue(company);
  const player = world.companies.find((item) => item.isPlayer && !item.bankrupt);
  let pressure = 1;
  if (player) {
    const playerShare = companyRelativeShare(world, player, player.industry);
    const ownShare = companyRelativeShare(world, company, company.industry);
    if (ownShare > 0 && playerShare > ownShare * 0.55) pressure = 1.25;
  }
  const rate = 0.025 + profile.riskAppetite * 0.045;
  company.marketingBudgetMonthly = clamp(revenue * rate * pressure, 30_000_000, 25_000_000_000);
}

function maybeResearch(world: WorldState, company: Company): void {
  const profile = company.ai;
  if (!profile) return;
  if (activeResearch(company).length >= 2) return;
  if (company.cash < 80_000_000_000) return;
  if (rand(world) > 0.45 + profile.riskAppetite * 0.15) return;
  let type = pick(world, RESEARCH_TYPES);
  if (profile.personality === 'visionary') type = rand(world) < 0.55 ? 'innovation' : type;
  if (profile.personality === 'frugal') type = rand(world) < 0.6 ? 'cost' : type;
  const targetIndustry = profile.targetIndustry ?? company.industry;
  const industry = INDUSTRIES[targetIndustry];
  const productName = `${industry.name.slice(0, 4)} ${productNameSeed(world)}`;
  const result = startResearch(company, type, world, {
    productName,
    targetIndustry,
    budget: 120_000_000 + profile.riskAppetite * 120_000_000,
  });
  if (result.ok && company.isPlayer) addNews(world, 'company', `${company.name} R&D 착수`, result.message, 1);
}

function productNameSeed(world: WorldState): string {
  const names = ['X', '프로', '맥스', '에코', '넥스트', '프라임', '노바', '시그니처'];
  return `${pick(world, names)}${Math.floor(rand(world) * 90 + 10)}`;
}

function maybeExpandCapacity(world: WorldState, company: Company): void {
  if (company.cash < 10_000_000_000) return;
  const products = activeProducts(company);
  if (products.length === 0) return;
  const demand = products.reduce((total, product) => total + product.dailyDemand * productUnitCost(company, product, world), 0);
  const capacity = productionCapacityValue(company, world);
  const tight = capacity > 0 && demand / capacity > 0.82;
  if (!tight) return;
  const factoryCost = facilityBuildCost('factory');
  const factories = facilitiesOf(company, 'factory');
  if (company.cash > factoryCost * 2.2 && factories.length < 6) {
    buildFacility(company, 'factory', world);
    return;
  }
  const upgradeTarget = factories.filter((facility) => facility.level < 5 && facility.constructionDaysLeft === 0).sort((a, b) => a.level - b.level)[0];
  if (upgradeTarget && company.cash > factoryCost * 1.6 && rand(world) < 0.4) {
    upgradeFacility(company, upgradeTarget.id, world);
  }
}

function maybeNewProduct(world: WorldState, company: Company): void {
  const profile = company.ai;
  if (!profile) return;
  if (activeProducts(company).length >= 4) return;
  if (company.cash < 60_000_000_000) return;
  if (rand(world) > 0.16) return;
  let industry: IndustryId = company.industry;
  if (profile.personality === 'visionary' && rand(world) < 0.18) {
    industry = pick(world, INDUSTRY_IDS.filter((id: IndustryId) => id !== company.industry));
    if (activeProducts(company).filter((product) => product.industry === industry).length > 0) return;
    profile.targetIndustry = industry;
  }
  const def = INDUSTRIES[industry];
  const product = createProduct(company, world, {
    name: `${productNameSeed(world)} ${def.name.slice(0, 3)}`,
    industry,
    quality: clamp(46 + company.tech * 0.25 + randRange(world, 0, 8), 35, 90),
    price: Math.round(def.referencePrice * randRange(world, 0.96, 1.15)),
    techLevel: clamp(company.tech + randRange(world, -4, 6), 10, 95),
  });
  company.products.push(product);
  if (industry !== company.industry) {
    addNews(world, 'market', `${company.name}, ${def.name} 시장 진출`, '신규 사업 포트폴리오를 확장했습니다.', 2);
  }
}

function handleSolvency(world: WorldState, company: Company): void {
  if (company.cash >= 0) return;
  const limit = borrowingLimit(company, world);
  const need = Math.abs(company.cash) + monthlyRevenue(company) * 0.3 + 5_000_000_000;
  if (limit > 100_000_000) {
    takeLoanFor(company, Math.min(limit, Math.max(need, 20_000_000_000)), world);
    return;
  }
  if (company.cash < -5_000_000_000) {
    declareBankruptcy(company, world);
  }
}

export function declareBankruptcy(company: Company, world: WorldState): void {
  if (company.bankrupt) return;
  company.bankrupt = true;
  company.bankruptDay = world.clock.day;
  company.products = [];
  company.employees = [];
  company.research = [];
  company.marketingBudgetMonthly = 0;
  company.loans = [];
  company.debt = 0;
  company.cash = 0;
  company.creditRating = 'D';
  addNews(
    world,
    'market',
    `${company.name}, 파산 선고`,
    '현금 흐름 악화와 채무 한도 초과로 법원에 파산을 신청했습니다. 시장에서 퇴출됩니다.',
    3,
  );
}

function maybeChangeStrategy(company: Company): void {
  if (!company.ai) return;
  if (company.cash < 0) {
    company.strategy = 'cost';
    return;
  }
  if (company.lastMonthlyNetIncome < 0) {
    company.strategy = 'profit';
    return;
  }
  if (company.ai.personality === 'visionary' && company.tech > 55) {
    company.strategy = 'innovation';
    return;
  }
  if (company.brand > company.tech + 22) {
    company.strategy = 'brand';
    return;
  }
  company.strategy = company.cash > monthlyRevenue(company) * 6 ? 'growth' : 'profit';
}

function maybeExitBusiness(world: WorldState, company: Company): void {
  const products = activeProducts(company);
  if (products.length <= 1) return;
  const candidates = products.filter(
    (product) =>
      world.clock.day - product.launchedDay > 240 &&
      (product.dailyDemand < 1.5 || product.relativeShare < 0.02) &&
      product.inventoryUnits > product.dailyDemand * 30,
  );
  if (candidates.length === 0) return;
  if (rand(world) > 0.3) return;
  const product = candidates[0];
  const inventoryCostBasis = Number.isFinite(product.inventoryCostBasis)
    ? Math.max(0, product.inventoryCostBasis ?? 0)
    : Math.max(0, product.inventoryUnits) * productUnitCost(company, product, world);
  company.currentMonth.other += inventoryCostBasis;
  product.status = 'discontinued';
  product.inventoryUnits = 0;
  product.inventoryCostBasis = 0;
  addNews(world, 'market', `${company.name}, ${product.name} 사업 철수`, '수익성이 낮은 제품 라인을 정리했습니다.', 1);
}

export function runAIDecisions(world: WorldState): void {
  for (const company of world.companies) {
    if (company.isPlayer || company.bankrupt || !company.ai) continue;
    const profile = company.ai;
    const difficultyFactor = world.difficulty === 'hard' ? 1.12 : world.difficulty === 'easy' ? 0.9 : 1;
    ensureStaffing(world, company);
    maybeChangeStrategy(company);
    adjustPrices(world, company);
    adjustMarketing(world, company);
    maybeResearch(world, company);
    maybeExpandCapacity(world, company);
    maybeExitBusiness(world, company);
    if (rand(world) < 0.22 * difficultyFactor) maybeNewProduct(world, company);

    if (rand(world) < 0.05 * profile.riskAppetite * difficultyFactor) {
      const targets = world.companies.filter(
        (other) => !other.isPlayer && !other.bankrupt && other.id !== company.id && canAcquire(company, other, world).ok,
      );
      if (targets.length > 0) {
        const target = targets.sort((a, b) => valuationOf(a, world) - valuationOf(b, world))[0];
        if (valuationOf(target, world) < valuationOf(company, world) * 0.25) acquireCompany(company, target, world);
      }
    }
    if (rand(world) < 0.015) aiAcquisition(world, company);
    handleSolvency(world, company);
    profile.lastDecisionDay = world.clock.day;
  }
}

export function aiPortfolioSummary(company: Company): Array<{ industry: IndustryId; products: number }> {
  const map = new Map<IndustryId, number>();
  for (const product of activeProducts(company)) {
    map.set(product.industry, (map.get(product.industry) ?? 0) + 1);
  }
  return [...map.entries()].map(([industry, products]) => ({ industry, products }));
}

export function competitorStrength(company: Company, world: WorldState): number {
  return companyValuation(company, world);
}

export function competitorSummaryLine(company: Company, world: WorldState): string {
  const valuation = companyValuation(company, world);
  return `기업가치 ${(valuation / 1e12).toFixed(2)}조원 · 직원 ${company.employees.length}명`;
}

export function aiCashReserve(company: Company): number {
  return company.cash * 0.2;
}

export function aiSalaryPressure(company: Company): number {
  return totalMonthlySalary(company) / Math.max(1, monthlyRevenue(company));
}
