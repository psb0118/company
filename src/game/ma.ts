import type { Company, Employee, WorldState } from '../types/game';
import { managementCapacity } from './employees';
import { addCash, productUnitCost, syncDebt, valuationOf } from './finance';
import { addNews } from './news';
import { clamp, makeId } from './rng';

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
      acquisitionPrice(company, world) < acquirer.cash * 0.8,
  );
  if (candidates.length === 0) return;
  const target = candidates.sort((a, b) => valuationOf(a, world) - valuationOf(b, world))[0];
  acquireCompany(acquirer, target, world);
}
