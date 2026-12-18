import type { Company, DepartmentId, IndustryId, StrategyId, WorldState } from '../types/game';
import { DEPARTMENT_META, INDUSTRY_IDS } from './constants';
import { INDUSTRIES } from './data/industries';
import { randomCity, randomPersonName, randomProductName } from './data/names';
import { activeProducts, companyRelativeShare, industryMarketConcentration } from './market';
import { departmentEffect, makeEmployee, managementCapacity, payrollMonthly, totalMonthlySalary } from './employees';
import { borrowingLimit, productUnitCost, takeLoanFor, valuationOf, valuationOf as companyValuation } from './finance';
import { productionCapacityValue } from './production';
import { allocatePosition, buildFacility, facilitiesOf, facilityBuildCost, upgradeFacility } from './city';
import { activeResearch, createProduct, startResearch } from './research';
import { acquireCompany, aiAcquisition, canAcquire } from './ma';
import { addCash } from './finance';
import { addNews } from './news';
import { clamp, makeId, pick, rand, randRange } from './rng';
import { currentReferencePrice } from './economy';

const RESEARCH_TYPES = ['product', 'process', 'quality', 'cost', 'patent', 'innovation'] as const;
const MAX_ACTIVE_AI_COMPANIES = 12;
const AI_DECISION_BASE_DAYS = 30;
const ENTRY_CANDIDATE_LIMIT = 4;
const EMPTY_MARKET_SCORE_BONUS = 0.06;
const EMPTY_MARKET_CHANCE_BONUS = 0.045;

function monthlyRevenue(company: Company): number {
  return activeProducts(company).reduce((total, product) => total + product.dailyDemand * product.price * 30, 0);
}

function aggressionOf(company: Company): number {
  const profile = company.ai;
  const base = clamp(profile?.aggression ?? profile?.riskAppetite ?? 0.5, 0, 1);
  if (profile?.personality === 'aggressive') return Math.max(base, 0.72);
  if (profile?.personality === 'cautious') return Math.min(base, 0.35);
  if (profile?.personality === 'frugal') return Math.min(base, 0.5);
  return base;
}

function ensureStaffing(world: WorldState, company: Company): void {
  const profile = company.ai;
  if (!profile) return;
  const strategyOffset = company.strategy === 'growth' ? 7 : company.strategy === 'cost' ? -7 : 0;
  const wanted = Math.min(managementCapacity(company), Math.max(12, 24 + company.facilities.length * 2 + strategyOffset));
  if (company.employees.length < wanted && company.cash > payrollMonthly(company) * 3) {
    const gaps = (Object.keys(DEPARTMENT_META) as DepartmentId[]).sort(
      (a, b) => departmentEffect(company, a) - departmentEffect(company, b),
    );
    const department = profile.preferredStrategy === 'innovation'
      ? 'rnd'
      : profile.preferredStrategy === 'brand'
        ? 'marketing'
        : profile.preferredStrategy === 'growth'
          ? 'sales'
          : gaps[0] ?? 'production';
    const hireCount = company.cash > payrollMonthly(company) * 8 && aggressionOf(company) > 0.65 ? 2 : 1;
    for (let i = 0; i < hireCount; i += 1) company.employees.push(makeEmployee(world, company, department));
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
  const aggression = aggressionOf(company);
  for (const product of activeProducts(company)) {
    const referencePrice = currentReferencePrice(world, product.industry);
    const inventoryDays = product.inventoryUnits / Math.max(1, product.dailyDemand);
    const stockout = product.lostUnits / Math.max(1, product.dailyDemand);
    const unitCost = productUnitCost(company, product, world);
    let change = 0;
    if (inventoryDays > 45) change -= 0.025 + aggression * 0.02;
    else if (inventoryDays > 25) change -= 0.01 + aggression * 0.01;
    if (stockout > 0.12 && inventoryDays < 10) change += 0.015 + (1 - aggression) * 0.015;
    if (company.strategy === 'growth' || profile.preferredStrategy === 'growth') change -= 0.003 + aggression * 0.004;
    if (company.strategy === 'profit' || company.strategy === 'cost') change += 0.004;
    if (profile.personality === 'frugal') change += 0.004;
    if (profile.personality === 'cautious') change += 0.002;
    if (profile.personality === 'aggressive') change -= 0.003;
    const minPrice = Math.max(unitCost * (1.06 + (1 - aggression) * 0.08), referencePrice * 0.62);
    const maxPrice = referencePrice * 1.9;
    product.price = clamp(product.price * (1 + change), minPrice, maxPrice);
  }
}

/** Marketing multiplier: 1.2 when the company trails a rival (AI or player) in any market it serves. */
export function aiCompetitivePressure(world: WorldState, company: Company): number {
  const industries = new Set(activeProducts(company).map((product) => product.industry));
  if (industries.size === 0) return 1;
  for (const industry of industries) {
    const snapshot = world.market[industry];
    if (!snapshot || snapshot.totalShareTracked <= 0) continue;
    const ownShare = companyRelativeShare(world, company, industry);
    if (ownShare <= 0) continue;
    let leaderShare = 0;
    for (const entry of snapshot.entries) {
      if (entry.companyId === company.id) continue;
      const rivalShare = entry.share / snapshot.totalShareTracked;
      if (rivalShare > leaderShare) leaderShare = rivalShare;
    }
    if (leaderShare > ownShare) return 1.2;
  }
  return 1;
}

function adjustMarketing(world: WorldState, company: Company): void {
  const profile = company.ai;
  if (!profile) return;
  const revenue = monthlyRevenue(company);
  const pressure = aiCompetitivePressure(world, company);
  const strategyRate: Record<StrategyId, number> = {
    growth: 0.045,
    profit: 0.022,
    innovation: 0.025,
    brand: 0.065,
    cost: 0.012,
  };
  const personalityRate = profile.personality === 'frugal'
    ? -0.012
    : profile.personality === 'cautious'
      ? -0.006
      : profile.personality === 'aggressive'
        ? 0.012
        : profile.personality === 'visionary'
          ? 0.004
          : 0;
  const riskRate = profile.riskAppetite * 0.018 + aggressionOf(company) * 0.012;
  const rate = clamp(strategyRate[company.strategy] + personalityRate + riskRate, 0.008, 0.09);
  company.marketingBudgetMonthly = clamp(revenue * rate * pressure, 20_000_000, 25_000_000_000);
}

function maybeResearch(world: WorldState, company: Company): void {
  const profile = company.ai;
  if (!profile || activeResearch(company).length >= 2 || company.cash < 80_000_000_000) return;
  const strategyBonus = company.strategy === 'innovation' || profile.preferredStrategy === 'innovation' ? 0.2 : 0;
  const chance = clamp(0.35 + profile.riskAppetite * 0.12 + strategyBonus, 0.2, 0.72);
  if (rand(world) > chance) return;
  let type = pick(world, RESEARCH_TYPES);
  if (profile.personality === 'visionary' || company.strategy === 'innovation') {
    type = rand(world) < 0.65 ? 'innovation' : type;
  } else if (profile.personality === 'frugal' || company.strategy === 'cost') {
    type = rand(world) < 0.7 ? 'cost' : type;
  } else if (company.strategy === 'brand') {
    type = rand(world) < 0.55 ? 'quality' : type;
  }
  const targetIndustry = profile.targetIndustry ?? company.industry;
  const industry = INDUSTRIES[targetIndustry];
  const productName = `${industry.name.slice(0, 4)} ${productNameSeed(world)}`;
  const result = startResearch(company, type, world, {
    productName,
    targetIndustry,
    budget: 100_000_000 + profile.riskAppetite * 140_000_000,
  });
  if (result.ok && company.isPlayer) addNews(world, 'company', `${company.name} R&D 착수`, result.message, 1);
}

function productNameSeed(world: WorldState): string {
  const names = ['X', '프로', '맥스', '에코', '넥스트', '프라임', '노바', '시그니처'];
  return `${pick(world, names)}${Math.floor(rand(world) * 90 + 10)}`;
}

function maybeExpandCapacity(world: WorldState, company: Company): void {
  const profile = company.ai;
  if (!profile || company.cash < 10_000_000_000) return;
  const products = activeProducts(company);
  if (products.length === 0) return;
  const demand = products.reduce((total, product) => total + product.dailyDemand * productUnitCost(company, product, world), 0);
  const capacity = productionCapacityValue(company, world);
  const threshold = clamp(0.86 - aggressionOf(company) * 0.1 + (company.strategy === 'cost' ? 0.08 : 0), 0.72, 0.96);
  if (!(capacity > 0 && demand / capacity > threshold)) return;
  if (company.strategy === 'cost' && aggressionOf(company) < 0.65) return;
  const factoryCost = facilityBuildCost('factory');
  const factories = facilitiesOf(company, 'factory');
  const reserveMonths = company.strategy === 'growth' ? 2.2 : 3.2;
  if (company.cash > factoryCost * reserveMonths && factories.length < 6) {
    buildFacility(company, 'factory', world);
    return;
  }
  const upgradeTarget = factories
    .filter((facility) => facility.level < 5 && facility.constructionDaysLeft === 0)
    .sort((a, b) => a.level - b.level)[0];
  if (upgradeTarget && company.cash > factoryCost * 1.6 && rand(world) < 0.25 + aggressionOf(company) * 0.25) {
    upgradeFacility(company, upgradeTarget.id, world);
  }
}

function maybeNewProduct(world: WorldState, company: Company): void {
  const profile = company.ai;
  if (!profile || activeProducts(company).length >= 4 || company.cash < 60_000_000_000) return;
  const strategyBonus = company.strategy === 'growth' || company.strategy === 'innovation' ? 0.08 : 0;
  const chance = clamp(0.08 + profile.riskAppetite * 0.08 + aggressionOf(company) * 0.08 + strategyBonus, 0.08, 0.32);
  if (rand(world) > chance) return;
  let industry: IndustryId = company.industry;
  if ((profile.personality === 'visionary' || company.strategy === 'innovation') && rand(world) < 0.2) {
    const alternatives = INDUSTRY_IDS.filter((id: IndustryId) => id !== company.industry);
    industry = pick(world, alternatives);
    if (activeProducts(company).some((product) => product.industry === industry)) return;
    profile.targetIndustry = industry;
  }
  const def = INDUSTRIES[industry];
  const product = createProduct(company, world, {
    name: `${productNameSeed(world)} ${def.name.slice(0, 3)}`,
    industry,
    quality: clamp(46 + company.tech * 0.25 + randRange(world, 0, 8), 35, 90),
    price: Math.round(currentReferencePrice(world, industry) * randRange(world, 0.96, 1.15)),
    techLevel: clamp(company.tech + randRange(world, -4, 6), 10, 95),
  });
  company.products.push(product);
  if (industry !== company.industry) {
    addNews(world, 'market', `${company.name}, ${def.name} 시장 진출`, '신규 사업 포트폴리오를 확장했습니다.', 2);
  }
}

function desiredStrategy(company: Company): StrategyId {
  const profile = company.ai;
  if (!profile) return company.strategy;
  if (company.cash < 0) return 'cost';
  if (company.lastMonthlyNetIncome < 0) return 'profit';
  if (profile.preferredStrategy === 'growth' && company.cash < monthlyRevenue(company) * 4) return 'profit';
  if (profile.preferredStrategy === 'innovation' && company.tech >= 55) return 'innovation';
  if (profile.preferredStrategy === 'brand' && company.brand >= 35) return 'brand';
  return profile.preferredStrategy;
}

function maybeChangeStrategy(world: WorldState, company: Company): void {
  const profile = company.ai;
  if (!profile) return;
  const desired = desiredStrategy(company);
  if (desired === company.strategy) {
    profile.strategyCandidate = undefined;
    profile.strategyCandidateSinceDay = undefined;
    return;
  }
  if (profile.strategyCandidate !== desired) {
    profile.strategyCandidate = desired;
    profile.strategyCandidateSinceDay = world.clock.day;
    return;
  }
  const candidateSince = profile.strategyCandidateSinceDay ?? world.clock.day;
  const minimumHoldDays = company.strategy === 'cost' && company.cash >= 0 ? 60 : 90;
  if (world.clock.day - candidateSince < minimumHoldDays) return;
  company.strategy = desired;
  profile.strategyChangedDay = world.clock.day;
  profile.strategyCandidate = undefined;
  profile.strategyCandidateSinceDay = undefined;
  addNews(world, 'market', `${company.name}, 경영 전략 조정`, `장기 경영 방향을 '${desired}' 중심으로 조정했습니다.`, 1);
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
  if (candidates.length === 0 || rand(world) > 0.3) return;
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

function reduceCostsForCrisis(world: WorldState, company: Company, stage: number): void {
  const profile = company.ai;
  if (!profile) return;
  if (stage === 1) {
    company.marketingBudgetMonthly *= 0.65;
    for (const project of activeResearch(company)) project.budgetMonthly *= 0.75;
    return;
  }
  company.marketingBudgetMonthly = stage >= 2 ? 0 : company.marketingBudgetMonthly;
  if (stage >= 2) {
    company.research = company.research.filter((project) => project.completed);
  }
  const lastRestructureDay = profile.lastRestructureDay ?? -Infinity;
  if (stage >= 2 && world.clock.day - lastRestructureDay >= 90 && company.employees.length > 12) {
    const count = Math.max(1, Math.floor(company.employees.length * (stage >= 3 ? 0.1 : 0.06)));
    const candidates = company.employees
      .filter((employee) => !employee.executive)
      .sort((a, b) => a.satisfaction - b.satisfaction);
    for (const employee of candidates.slice(0, count)) {
      addCash(company, -employee.salaryMonthly * 1.5, 'other', `${employee.name} 구조조정 퇴직금`, world.clock.day);
      company.employees = company.employees.filter((item) => item.id !== employee.id);
    }
    profile.lastRestructureDay = world.clock.day;
  }
}

function handleSolvency(world: WorldState, company: Company): void {
  const profile = company.ai;
  if (!profile) return;
  if (company.cash >= 0) {
    company.cashNegativeDays = 0;
    profile.crisisStage = 0;
    return;
  }

  const limit = borrowingLimit(company, world);
  const need = Math.abs(company.cash) + monthlyRevenue(company) * 0.3 + 5_000_000_000;
  if (limit >= 100_000_000) {
    const loanAmount = Math.min(limit, Math.max(need, 100_000_000));
    const loan = takeLoanFor(company, loanAmount, world);
    if (loan.ok && company.cash >= 0) {
      company.cashNegativeDays = 0;
      profile.crisisStage = 0;
      return;
    }
  }

  const stage = company.cashNegativeDays >= 90 ? 3 : company.cashNegativeDays >= 60 ? 2 : 1;
  profile.crisisStage = stage;
  reduceCostsForCrisis(world, company, stage);
  if (company.cashNegativeDays >= 120 && company.cash < -5_000_000_000) {
    declareBankruptcy(company, world);
  }
}

/** Updates consecutive negative-cash days once per simulated day, not once per AI decision. */
export function updateAICashDistress(world: WorldState): void {
  for (const company of world.companies) {
    if (company.isPlayer || company.bankrupt || !company.ai) continue;
    if (company.cash < 0) {
      company.cashNegativeDays = (company.cashNegativeDays ?? 0) + 1;
    } else {
      company.cashNegativeDays = 0;
      company.ai.crisisStage = 0;
    }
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

function stableOffset(companyId: string): number {
  let hash = 0;
  for (let index = 0; index < companyId.length; index += 1) hash = (hash * 31 + companyId.charCodeAt(index)) >>> 0;
  return (hash % 24) + 1;
}

function decisionInterval(company: Company): number {
  return AI_DECISION_BASE_DAYS + Math.round((1 - aggressionOf(company)) * 8);
}

function runCompanyDecision(world: WorldState, company: Company): void {
  const profile = company.ai;
  if (!profile) return;
  const difficultyFactor = world.difficulty === 'hard' ? 1.25 : world.difficulty === 'easy' ? 0.9 : 1;
  ensureStaffing(world, company);
  maybeChangeStrategy(world, company);
  adjustPrices(world, company);
  adjustMarketing(world, company);
  maybeResearch(world, company);
  maybeExpandCapacity(world, company);
  maybeExitBusiness(world, company);
  const productChance = (0.16 + aggressionOf(company) * 0.1) * difficultyFactor;
  if (rand(world) < productChance) maybeNewProduct(world, company);

  const acquisitionChance = (0.012 + aggressionOf(company) * 0.035) * difficultyFactor;
  if (company.strategy === 'growth') {
    if (rand(world) < acquisitionChance) {
      const targets = world.companies.filter(
        (other) => !other.isPlayer && !other.bankrupt && other.id !== company.id && canAcquire(company, other, world).ok,
      );
      if (targets.length > 0) {
        const target = targets.sort((a, b) => valuationOf(a, world) - valuationOf(b, world))[0];
        if (valuationOf(target, world) < valuationOf(company, world) * 0.25) acquireCompany(company, target, world);
      }
    }
  }
  if (rand(world) < 0.006 + aggressionOf(company) * 0.012) aiAcquisition(world, company);
  handleSolvency(world, company);
  profile.lastDecisionDay = world.clock.day;
  profile.nextDecisionDay = world.clock.day + decisionInterval(company);
}

export function foundAIEntrant(world: WorldState, industry: IndustryId): Company {
  const personality = pick(world, ['aggressive', 'balanced', 'cautious', 'visionary', 'frugal'] as const);
  const preferredStrategy: StrategyId = pick(world, ['growth', 'profit', 'innovation', 'brand', 'cost'] as const);
  const initialCapital = randRange(world, 70_000_000_000, 150_000_000_000);
  const namePrefixes = ['네오', '오로라', '브릿지', '에버', '코어', '오픈', '유니온', '프론티어', '블루'];
  const nameSuffixes = ['랩스', '테크', '그룹', '솔루션', '파트너스', '웍스', '산업'];
  const baseName = `${pick(world, namePrefixes)}${pick(world, nameSuffixes)}`;
  let name = baseName;
  let suffix = 2;
  while (world.companies.some((company) => company.name === name)) {
    name = `${baseName} ${suffix}`;
    suffix += 1;
  }
  const brand = randRange(world, 22, 42);
  const tech = randRange(world, 24, 48);
  const company: Company = {
    id: makeId('co'),
    name,
    ceoName: randomPersonName(() => rand(world)),
    isPlayer: false,
    industry,
    description: `${INDUSTRIES[industry].name} 분야에 새롭게 진입한 신생 기업.`,
    strategy: preferredStrategy,
    logoGlyph: '◆',
    color: ['#38bdf8', '#34d399', '#f59e0b', '#a78bfa', '#fb7185'][Math.floor(rand(world) * 5)],
    hqCity: randomCity(() => rand(world)),
    foundedDay: world.clock.day,
    cash: 0,
    debt: 0,
    loans: [],
    creditRating: 'BBB',
    brand,
    tech,
    reputation: 45 + rand(world) * 15,
    costReduction: preferredStrategy === 'cost' ? 0.035 : 0.01,
    patents: Math.floor(rand(world) * 4),
    employees: [],
    products: [],
    facilities: [],
    research: [],
    marketingBudgetMonthly: 100_000_000,
    benefitsRate: 0.08,
    sharePrice: 0,
    sharesOutstanding: 100_000_000,
    ipoDone: false,
    dividendPayoutRate: 0.05,
    ledger: [],
    monthly: [],
    annual: [],
    currentMonth: {
      revenue: 0,
      cogs: 0,
      salaries: 0,
      marketing: 0,
      rnd: 0,
      upkeep: 0,
      interest: 0,
      tax: 0,
      other: 0,
      unitsProduced: 0,
      unitsSold: 0,
    },
    taxLossCarryforward: 0,
    startingCash: initialCapital,
    bankrupt: false,
    bankruptDay: null,
    ai: {
      personality,
      riskAppetite: randRange(world, 0.25, 0.8),
      preferredStrategy,
      aggression: randRange(world, 0.2, 0.85),
      lastDecisionDay: world.clock.day,
      nextDecisionDay: world.clock.day + Math.floor(rand(world) * 20) + 10,
      strategyChangedDay: world.clock.day,
      targetIndustry: industry,
      crisisStage: 0,
    },
    lastMonthlyRevenue: 0,
    lastMonthlyNetIncome: 0,
    cashNegativeDays: 0,
    departmentTargets: {
      executive: 1,
      hr: 1,
      rnd: 2,
      production: 3,
      marketing: 2,
      sales: 2,
      finance: 1,
      strategy: 1,
      logistics: 1,
    },
  };

  world.companies.push(company);
  const hqPosition = allocatePosition(world);
  company.facilities.push({
    id: makeId('fac'),
    type: 'hq',
    name: '본사',
    level: 1,
    constructionDaysLeft: 0,
    builtDay: world.clock.day,
    x: hqPosition.x,
    z: hqPosition.z,
  });
  const factoryPosition = allocatePosition(world);
  company.facilities.push({
    id: makeId('fac'),
    type: 'factory',
    name: '생산 공장',
    level: 1,
    constructionDaysLeft: 0,
    builtDay: world.clock.day,
    x: factoryPosition.x,
    z: factoryPosition.z,
  });
  const employeeCount = 8 + Math.floor(rand(world) * 5);
  const departments: DepartmentId[] = ['production', 'sales', 'marketing', 'rnd', 'finance', 'hr'];
  for (let index = 0; index < employeeCount; index += 1) {
    company.employees.push(makeEmployee(world, company, departments[index % departments.length]));
  }
  const definition = INDUSTRIES[industry];
  const product = createProduct(company, world, {
    name: randomProductName(industry, () => rand(world)),
    industry,
    quality: clamp(40 + tech * 0.45 + randRange(world, 0, 8), 35, 78),
    price: Math.round(currentReferencePrice(world, industry) * randRange(world, 0.98, 1.12)),
    techLevel: clamp(tech + randRange(world, -3, 5), 10, 80),
  });
  product.inventoryUnits = 100;
  product.inventoryCostBasis = product.inventoryUnits * productUnitCost(company, product, world);
  company.products.push(product);
  addCash(company, initialCapital, 'equity', '창업 초기 자본금', world.clock.day);
  company.lastMonthlyRevenue = monthlyRevenue(company);
  company.lastMonthlyNetIncome = company.lastMonthlyRevenue * 0.06;
  company.sharePrice = Math.max(1000, initialCapital / company.sharesOutstanding);
  addNews(world, 'market', `${company.name}, ${definition.name} 시장 신규 진입`, '새로운 기업이 시장에 진입해 경쟁이 한층 치열해질 전망입니다.', 2);
  return company;
}

/** Scores how attractive an industry is for a new AI entrant. Lower scores rank first. */
export function aiEntryAttractiveness(
  world: WorldState,
  industry: IndustryId,
  activeCount: number,
): { score: number; chanceBonus: number } {
  const growth = clamp(world.industries[industry].growthRate, -0.08, 0.12);
  const concentration = industryMarketConcentration(world, industry);
  const emptyMarket = activeCount === 0;
  const score =
    activeCount * 0.12 -
    growth * 0.6 -
    concentration * 0.18 -
    (emptyMarket ? EMPTY_MARKET_SCORE_BONUS : 0);
  const chanceBonus = emptyMarket
    ? EMPTY_MARKET_CHANCE_BONUS
    : clamp((concentration - 0.1) * 0.05, 0, EMPTY_MARKET_CHANCE_BONUS);
  return { score, chanceBonus };
}

function maybeFoundNewEntrant(world: WorldState): void {
  if (world.clock.day <= 0 || world.clock.day % 90 !== 0) return;
  if (world.lastAIEntrantCheckDay === world.clock.day) return;
  world.lastAIEntrantCheckDay = world.clock.day;
  const activeAIs = world.companies.filter((company) => !company.isPlayer && !company.bankrupt);
  if (activeAIs.length >= MAX_ACTIVE_AI_COMPANIES) return;
  const counts = new Map<IndustryId, number>();
  for (const company of activeAIs) counts.set(company.industry, (counts.get(company.industry) ?? 0) + 1);
  const candidates = INDUSTRY_IDS
    .map((industry) => {
      const activeCount = counts.get(industry) ?? 0;
      const { score, chanceBonus } = aiEntryAttractiveness(world, industry, activeCount);
      return { industry, activeCount, score, chanceBonus };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, ENTRY_CANDIDATE_LIMIT);
  const chosen = pick(world, candidates);
  const marketPressure = clamp(chosen.activeCount * 0.025, 0, 0.12);
  const growthBonus = clamp(world.industries[chosen.industry].growthRate * 0.35, -0.03, 0.04);
  const entryChance = clamp(0.2 + growthBonus - marketPressure + chosen.chanceBonus, 0.08, 0.3);
  if (rand(world) < entryChance) foundAIEntrant(world, chosen.industry);
}

export function runAIDecisions(world: WorldState): void {
  const decidedToday = new Set<string>();
  for (const company of world.companies.slice()) {
    if (company.isPlayer || company.bankrupt || !company.ai) continue;
    const profile = company.ai;
    if (!Number.isFinite(profile.nextDecisionDay)) {
      profile.nextDecisionDay = world.clock.day + stableOffset(company.id);
    }
    if (world.clock.day < (profile.nextDecisionDay ?? 0)) continue;
    runCompanyDecision(world, company);
    decidedToday.add(company.id);
  }
  maybeFoundNewEntrant(world);

  // At the 120-day limit, give companies without a scheduled decision a final rescue-loan check.
  for (const company of world.companies) {
    if (!company.isPlayer && !company.bankrupt && company.ai &&
      !decidedToday.has(company.id) &&
      company.cashNegativeDays >= 120 && company.cash < -5_000_000_000) {
      handleSolvency(world, company);
    }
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
