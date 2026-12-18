import type {
  ActionResult,
  Company,
  DepartmentId,
  IndustryId,
  Product,
  ResearchType,
  StrategyId,
  WorldState,
} from '../types/game';
import { INDUSTRIES } from './data/industries';
import { DEPARTMENT_META, RANKS, STRATEGY_META } from './constants';
import { departmentEffect, expectedSalary, makeEmployee, managementCapacity, promoteRank, totalMonthlySalary } from './employees';
import { addCash, issueSharesFor, ipoCompany, payDividendFor, productUnitCost, repayLoanFor, takeLoanFor, valuationOf } from './finance';
import { activeProducts, companyRelativeShare } from './market';
import { createProduct, startResearch, cancelResearch, accelerateResearch, activeResearch, researchSlots } from './research';
import { buildFacility, sellFacility, upgradeFacility } from './city';
import { acquisitionPrice, acquireCompany, canAcquire } from './ma';
import { addNews } from './news';
import { buildCostEstimate } from './estimates';
import { clamp, makeId, randRange } from './rng';
import { currentReferencePrice } from './economy';

export function getPlayer(world: WorldState): Company | undefined {
  return world.companies.find((company) => company.isPlayer);
}

function fail(message: string): ActionResult {
  return { ok: false, message };
}

function ok(message: string): ActionResult {
  return { ok: true, message };
}

function guard(world: WorldState): Company | null {
  const player = getPlayer(world);
  if (!player) return null;
  if (player.bankrupt) return null;
  return player;
}

export function setStrategy(world: WorldState, strategy: StrategyId): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  if (!STRATEGY_META[strategy]) return fail('알 수 없는 전략입니다.');
  company.strategy = strategy;
  return ok(`경영 전략을 '${STRATEGY_META[strategy].name}'(으)로 변경했습니다.`);
}

export function updateCompanyProfile(
  world: WorldState,
  input: { name?: string; description?: string; logoGlyph?: string; color?: string },
): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (name.length < 2 || name.length > 30) return fail('기업명은 2~30자 이내로 입력하세요.');
    company.name = name;
  }
  if (input.description !== undefined) {
    if (input.description.length > 300) return fail('기업 설명은 300자 이내로 입력하세요.');
    company.description = input.description;
  }
  if (input.logoGlyph) company.logoGlyph = input.logoGlyph.slice(0, 4);
  if (input.color && /^#[0-9a-fA-F]{6}$/.test(input.color)) company.color = input.color;
  return ok('기업 정보를 저장했습니다.');
}

export function setDepartmentTarget(world: WorldState, department: DepartmentId, target: number): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  if (!Number.isInteger(target) || target < 0 || target > 200) return fail('목표 인원은 0~200명 사이여야 합니다.');
  company.departmentTargets[department] = target;
  return ok('부서 목표 인원을 변경했습니다.');
}

export function hireEmployees(world: WorldState, department: DepartmentId, count = 1): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  if (count < 1 || count > 10) return fail('한 번에 1~10명을 채용할 수 있습니다.');
  const capacity = managementCapacity(company);
  if (company.employees.length + count > capacity) {
    return fail(`관리 인력 한도를 초과합니다. (현재 ${company.employees.length}/${capacity}명) 본사나 사무실을 확장하세요.`);
  }
  const hires = [];
  let totalCost = 0;
  for (let index = 0; index < count; index += 1) {
    const employee = makeEmployee(world, company, department);
    hires.push(employee);
    totalCost += employee.salaryMonthly * 0.9;
  }
  if (company.cash < totalCost) return fail(`채용 비용이 부족합니다. 필요: ${(totalCost / 1e8).toFixed(2)}억원`);
  addCash(company, -totalCost, 'other', '채용 비용', world.clock.day);
  company.employees.push(...hires);
  return ok(`${count}명을 ${departmentName(department)} 부서에 채용했습니다. (비용 ${(totalCost / 1e4).toFixed(0)}만원)`);
}

function departmentName(department: DepartmentId): string {
  return DEPARTMENT_META[department]?.name ?? department;
}

export function fireEmployee(world: WorldState, employeeId: string): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const employee = company.employees.find((item) => item.id === employeeId);
  if (!employee) return fail('직원을 찾을 수 없습니다.');
  if (employee.executive && company.employees.filter((item) => item.executive).length <= 1) {
    return fail('마지막 임원은 해고할 수 없습니다. 다른 임원을 먼저 임명하세요.');
  }
  const severance = employee.salaryMonthly * 1.5;
  if (company.cash < severance) return fail('퇴직금을 지급할 현금이 부족합니다.');
  addCash(company, -severance, 'other', `${employee.name} 퇴직금`, world.clock.day);
  company.employees = company.employees.filter((item) => item.id !== employeeId);
  for (const other of company.employees) other.satisfaction = clamp(other.satisfaction - 2, 10, 100);
  return ok(`${employee.name}을(를) 해고했습니다. 퇴직금 ${(severance / 1e4).toFixed(0)}만원.`);
}

export function promoteEmployee(world: WorldState, employeeId: string): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const employee = company.employees.find((item) => item.id === employeeId);
  if (!employee) return fail('직원을 찾을 수 없습니다.');
  const next = promoteRank(employee);
  if (!next) return fail('이미 최고 직급입니다.');
  employee.rank = next;
  employee.salaryMonthly = Math.round(employee.salaryMonthly * 1.1);
  employee.satisfaction = clamp(employee.satisfaction + 8, 10, 100);
  employee.executive = next === 'executive';
  return ok(`${employee.name}을(를) ${RANKS.find((item) => item.id === next)?.name ?? next}(으)로 승진시켰습니다.`);
}

export function setEmployeeSalary(world: WorldState, employeeId: string, salary: number): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const employee = company.employees.find((item) => item.id === employeeId);
  if (!employee) return fail('직원을 찾을 수 없습니다.');
  const fair = expectedSalary(company, employee.rank, employee.skill);
  if (!Number.isFinite(salary) || salary < fair * 0.55 || salary > fair * 2.2) {
    return fail(`급여는 시장 적정가(월 ${Math.round(fair / 1e4).toLocaleString()}만원)의 55%~220% 범위여야 합니다.`);
  }
  employee.salaryMonthly = Math.round(salary / 10_000) * 10_000;
  const ratio = employee.salaryMonthly / fair;
  employee.satisfaction = clamp(45 + (ratio - 1) * 80 + company.benefitsRate * 120, 10, 100);
  return ok(`${employee.name}의 급여를 월 ${(employee.salaryMonthly / 1e4).toFixed(0)}만원으로 조정했습니다.`);
}

export function transferEmployee(world: WorldState, employeeId: string, department: DepartmentId): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const employee = company.employees.find((item) => item.id === employeeId);
  if (!employee) return fail('직원을 찾을 수 없습니다.');
  if (employee.department === department) return fail('이미 해당 부서에 소속되어 있습니다.');
  employee.department = department;
  employee.satisfaction = clamp(employee.satisfaction - 3, 10, 100);
  return ok(`${employee.name}을(를) ${departmentName(department)} 부서로 이동했습니다.`);
}

export function appointExecutive(world: WorldState, employeeId: string): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const employee = company.employees.find((item) => item.id === employeeId);
  if (!employee) return fail('직원을 찾을 수 없습니다.');
  if (employee.executive) return fail('이미 임원입니다.');
  if (company.employees.filter((item) => item.executive).length >= 4) return fail('임원은 최대 4명까지 임명할 수 있습니다.');
  employee.rank = 'executive';
  employee.executive = true;
  employee.salaryMonthly = Math.max(employee.salaryMonthly, 15_000_000);
  employee.satisfaction = clamp(employee.satisfaction + 12, 10, 100);
  return ok(`${employee.name}을(를) 임원으로 임명했습니다.`);
}

export function setBenefitsRate(world: WorldState, rate: number): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  if (!Number.isFinite(rate) || rate < 0 || rate > 0.3) return fail('복지 비율은 0%~30% 사이여야 합니다.');
  company.benefitsRate = rate;
  for (const employee of company.employees) employee.satisfaction = clamp(employee.satisfaction + (rate * 100 - 4) * 0.4, 10, 100);
  return ok(`복지 예산을 급여의 ${(rate * 100).toFixed(0)}%로 설정했습니다.`);
}

export function setMarketingBudget(world: WorldState, amount: number): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  if (!Number.isFinite(amount) || amount < 0 || amount > 5_000_000_000) {
    return fail('월 마케팅 예산은 0~50억원 사이여야 합니다.');
  }
  company.marketingBudgetMonthly = Math.round(amount / 10_000_000) * 10_000_000;
  return ok(`월 마케팅 예산을 ${(company.marketingBudgetMonthly / 1e8).toFixed(1)}억원으로 설정했습니다.`);
}

export function runCampaign(world: WorldState, amount: number): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  if (!Number.isFinite(amount) || amount < 500_000_000 || amount > 30_000_000_000) {
    return fail('캠페인 예산은 5억~300억원 사이여야 합니다.');
  }
  if (company.cash < amount) return fail('캠페인 예산이 부족합니다.');
  const marketing = departmentEffect(company, 'marketing');
  const gain = Math.sqrt(amount / 1e8) * 0.45 * (0.5 + marketing);
  addCash(company, -amount, 'marketing', '브랜드 캠페인', world.clock.day);
  company.brand = clamp(company.brand + gain, 2, 99);
  company.reputation = clamp(company.reputation + gain * 0.4, 0, 100);
  return ok(`브랜드 캠페인을 실행했습니다. 브랜드 가치 +${gain.toFixed(2)}, 비용 ${(amount / 1e8).toFixed(1)}억원.`);
}

export function setProductPrice(world: WorldState, productId: string, price: number): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const product = company.products.find((item) => item.id === productId);
  if (!product) return fail('제품을 찾을 수 없습니다.');
  const ref = currentReferencePrice(world, product.industry);
  const cost = productUnitCost(company, product, world);
  if (!Number.isFinite(price) || price < ref * 0.45 || price > ref * 2.6) {
    return fail(`가격은 시장 기준가의 45%~260% 범위여야 합니다.`);
  }
  if (price < cost * 0.9) return fail('판매 가격이 생산 원가보다 낮습니다. 원가 이하 판매는 허용되지 않습니다.');
  product.price = Math.round(price);
  return ok(`${product.name} 가격을 ${product.price.toLocaleString('ko-KR')}원으로 변경했습니다.`);
}

export function setProductProductionShare(world: WorldState, productId: string, share: number): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const product = company.products.find((item) => item.id === productId);
  if (!product) return fail('제품을 찾을 수 없습니다.');
  if (!Number.isFinite(share) || share < 0.05 || share > 5) return fail('생산 비중은 0.05~5 사이여야 합니다.');
  product.productionShare = share;
  return ok(`${product.name}의 생산 비중을 변경했습니다.`);
}

export function discontinueProduct(world: WorldState, productId: string): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const product = company.products.find((item) => item.id === productId && item.status === 'active');
  if (!product) return fail('판매 중인 제품을 찾을 수 없습니다.');
  if (activeProducts(company).length <= 1) return fail('마지막 제품은 단종할 수 없습니다.');
  const inventoryCostBasis = Number.isFinite(product.inventoryCostBasis)
    ? Math.max(0, product.inventoryCostBasis ?? 0)
    : product.inventoryUnits * productUnitCost(company, product, world);
  const salvage = inventoryCostBasis * 0.35;
  const writeOff = inventoryCostBasis - salvage;
  addCash(company, salvage, 'sale-asset', `${product.name} 재고 처분`, world.clock.day);
  company.currentMonth.other += writeOff;
  product.status = 'discontinued';
  product.inventoryUnits = 0;
  product.inventoryCostBasis = 0;
  addNews(world, 'company', `${company.name}, ${product.name} 단종`, '제품 라인을 정리하고 재고를 처분했습니다.', 1);
  return ok(`${product.name}을(를) 단종했습니다. 재고 처분으로 ${(salvage / 1e8).toFixed(2)}억원을 회수했습니다.`);
}

export function beginResearch(
  world: WorldState,
  type: ResearchType,
  options: { productName?: string; targetIndustry?: IndustryId; budget?: number },
): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const result = startResearch(company, type, world, options);
  if (result.ok) addNews(world, 'company', `${company.name}, R&D 착수`, result.message, 1);
  return result;
}

export function stopResearch(world: WorldState, projectId: string): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  return cancelResearch(company, projectId);
}

export function boostResearch(world: WorldState, projectId: string): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  return accelerateResearch(company, projectId, world);
}

export function buildCompanyFacility(world: WorldState, type: 'hq' | 'factory' | 'lab' | 'logistics' | 'office' | 'branch'): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const result = buildFacility(company, type, world);
  if (result.ok) addNews(world, 'company', `${company.name}, 시설 투자`, result.message, 1);
  return result;
}

export function upgradeCompanyFacility(world: WorldState, facilityId: string): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  return upgradeFacility(company, facilityId, world);
}

export function sellCompanyFacility(world: WorldState, facilityId: string): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  return sellFacility(company, facilityId, world);
}

export function loanAction(world: WorldState, amount: number): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const result = takeLoanFor(company, amount, world);
  if (result.ok) addNews(world, 'finance', `${company.name}, 자금 조달`, result.message, 1);
  return result;
}

export function repayLoanAction(world: WorldState, loanId: string, amount: number): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  return repayLoanFor(company, loanId, amount, world);
}

export function issueSharesAction(world: WorldState, ratio: number): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const result = issueSharesFor(company, ratio, world);
  if (result.ok) addNews(world, 'finance', `${company.name}, 신주 발행`, result.message, 2);
  return result;
}

export function ipoAction(world: WorldState): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const result = ipoCompany(company, world);
  if (result.ok) addNews(world, 'finance', `${company.name}, 코스피 상장`, result.message, 3);
  return result;
}

export function dividendAction(world: WorldState, payoutRatio: number): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const result = payDividendFor(company, payoutRatio, world);
  if (result.ok) addNews(world, 'finance', `${company.name}, 배당 실시`, result.message, 2);
  return result;
}

export function enterIndustry(world: WorldState, industry: IndustryId): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const def = INDUSTRIES[industry];
  if (activeProducts(company).some((product) => product.industry === industry)) {
    return fail('이미 해당 산업에 판매 중인 제품이 있습니다.');
  }
  if (activeProducts(company).length >= 6) return fail('동시에 판매할 수 있는 제품은 최대 6개입니다.');
  const barrierMultiplier = def.entryBarrier === 'high' ? 2.4 : def.entryBarrier === 'medium' ? 1.5 : 0.9;
  const cost = Math.round(12_000_000_000 * barrierMultiplier);
  if (company.cash < cost) return fail(`신규 시장 진출 비용이 부족합니다. 필요: ${(cost / 1e8).toFixed(0)}억원`);
  addCash(company, -cost, 'capex', `${def.name} 시장 진출`, world.clock.day);
  const product = createProduct(company, world, {
    name: `${def.name.slice(0, 3)} 첫 제품`,
    industry,
    quality: clamp(38 + company.tech * 0.3, 30, 85),
    price: Math.round(currentReferencePrice(world, industry)),
    techLevel: clamp(company.tech * 0.8, 10, 90),
  });
  product.brand = company.brand * 0.9;
  product.productionShare = 1;
  company.products.push(product);
  addNews(world, 'market', `${company.name}, ${def.name} 시장 진출`, `신규 사업 진출 비용 ${(cost / 1e8).toFixed(0)}억원. 첫 제품을 출시했습니다.`, 2);
  return ok(`${def.name} 시장에 진출했습니다. 초기 비용 ${(cost / 1e8).toFixed(0)}억원.`);
}

export function acquireAction(world: WorldState, targetId: string): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  const target = world.companies.find((item) => item.id === targetId);
  if (!target) return fail('인수 대상을 찾을 수 없습니다.');
  const check = canAcquire(company, target, world);
  if (!check.ok) return fail(check.reason ?? '인수할 수 없습니다.');
  return acquireCompany(company, target, world);
}

export function setAutoSaveSettings(world: WorldState, enabled: boolean, everyDays: number): ActionResult {
  if (!Number.isFinite(everyDays) || everyDays < 1 || everyDays > 90) return fail('자동 저장 주기는 1~90일 사이여야 합니다.');
  world.settings.autoSaveEnabled = enabled;
  world.settings.autoSaveEveryDays = Math.round(everyDays);
  return ok('자동 저장 설정을 변경했습니다.');
}

export function setTargetInventory(world: WorldState, days: number): ActionResult {
  if (!Number.isFinite(days) || days < 3 || days > 120) return fail('목표 재고 일수는 3~120일 사이여야 합니다.');
  world.settings.targetInventoryDays = Math.round(days);
  return ok(`목표 재고를 ${Math.round(days)}일분으로 설정했습니다.`);
}

export function acceptInvestment(world: WorldState): ActionResult {
  const company = guard(world);
  if (!company) return fail('경영할 수 있는 기업이 없습니다.');
  if (company.cash > 20_000_000_000) return fail('현금이 충분할 때는 투자 유치를 진행하지 않습니다. (20억원 이하일 때 가능)');
  const valuation = Math.max(valuationOf(company, world), 50_000_000_000);
  const amount = Math.min(1e11, valuation * 0.12);
  const newShares = Math.round((company.sharesOutstanding * amount) / Math.max(1, valuation - amount));
  company.sharesOutstanding += newShares;
  addCash(company, amount, 'equity', '전략적 투자 유치', world.clock.day);
  company.brand = clamp(company.brand + 0.8, 0, 99);
  addNews(world, 'finance', `${company.name}, 투자 유치 성공`, `${(amount / 1e8).toFixed(0)}억원 규모의 전략적 투자를 유치했습니다.`, 2);
  return ok(`${(amount / 1e8).toFixed(0)}억원을 유치했습니다. 지분 ${(newShares / company.sharesOutstanding * 100).toFixed(1)}%를 희석했습니다.`);
}

/** Derived values for the expansion screen. */
export function acquisitionEstimate(world: WorldState, targetId: string): number {
  const target = world.companies.find((item) => item.id === targetId);
  return target ? acquisitionPrice(target, world) : 0;
}

export function expansionCost(world: WorldState, industry: IndustryId): number {
  void world;
  const def = INDUSTRIES[industry];
  const multiplier = def.entryBarrier === 'high' ? 2.4 : def.entryBarrier === 'medium' ? 1.5 : 0.9;
  return Math.round(12_000_000_000 * multiplier);
}

export function companyDisabledReason(company: Company): string | null {
  return company.bankrupt ? '파산한 기업입니다.' : null;
}

export function departmentCapacityInfo(world: WorldState): { current: number; capacity: number } {
  const company = getPlayer(world);
  if (!company) return { current: 0, capacity: 0 };
  return { current: company.employees.length, capacity: managementCapacity(company) };
}

export function marketingReach(world: WorldState, amount: number): number {
  const company = getPlayer(world);
  if (!company) return 0;
  const effect = departmentEffect(company, 'marketing');
  return Math.sqrt(Math.max(0, amount) / 1e8) * (0.5 + effect);
}

export function relativeShareOfPlayer(world: WorldState): number {
  const company = getPlayer(world);
  if (!company) return 0;
  return companyRelativeShare(world, company, company.industry);
}

export function researchSlotInfo(world: WorldState): { used: number; slots: number } {
  const company = getPlayer(world);
  if (!company) return { used: 0, slots: 0 };
  return { used: activeResearch(company).length, slots: researchSlots(company) };
}

export function makeManualProduct(world: WorldState, industry: IndustryId): Product | null {
  const company = getPlayer(world);
  if (!company) return null;
  const def = INDUSTRIES[industry];
  const product = createProduct(company, world, {
    name: `신제품 ${company.products.length + 1}`,
    industry,
    quality: 40 + company.tech * 0.3,
    price: currentReferencePrice(world, industry),
    techLevel: company.tech,
  });
  company.products.push(product);
  return product;
}

export function productMargin(company: Company, product: Product, world: WorldState): number {
  const cost = productUnitCost(company, product, world);
  return product.price > 0 ? 1 - cost / product.price : 0;
}

export function salaryBudgetInfo(world: WorldState): { monthly: number; yearly: number; perEmployee: number } {
  const company = getPlayer(world);
  if (!company) return { monthly: 0, yearly: 0, perEmployee: 0 };
  const monthly = totalMonthlySalary(company);
  return { monthly, yearly: monthly * 12, perEmployee: company.employees.length > 0 ? monthly / company.employees.length : 0 };
}

export function randomRaiseSeed(world: WorldState): number {
  return randRange(world, 0, 1);
}

export function departmentCost(world: WorldState, department: DepartmentId): number {
  const company = getPlayer(world);
  if (!company) return 0;
  return company.employees
    .filter((employee) => employee.department === department)
    .reduce((total, employee) => total + employee.salaryMonthly, 0);
}

export function productCost(world: WorldState, productId: string): number {
  const company = getPlayer(world);
  const product = company?.products.find((item) => item.id === productId);
  if (!company || !product) return 0;
  return productUnitCost(company, product, world);
}

export function makeExtraProduct(world: WorldState, industry: IndustryId): Product | null {
  return makeManualProduct(world, industry);
}

export function reserveBudgetForBuild(world: WorldState, kind: 'hq' | 'factory' | 'lab' | 'logistics' | 'office' | 'branch'): number {
  return buildCostEstimate(kind);
}

export function newId(prefix: string): string {
  return makeId(prefix);
}
