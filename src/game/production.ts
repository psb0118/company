import type { Company, FacilityType, Product, WorldState } from '../types/game';
import { clamp } from './rng';
import { departmentEffect } from './employees';
import { addCash, productUnitCost } from './finance';
import { activeProducts } from './market';

export function builtLevels(company: Company, type: FacilityType): number {
  return company.facilities
    .filter((facility) => facility.type === type && facility.constructionDaysLeft === 0)
    .reduce((total, facility) => total + facility.level, 0);
}

export function productionCapacityValue(company: Company, world: WorldState): number {
  if (company.bankrupt) return 0;
  const hq = Math.max(1, builtLevels(company, 'hq'));
  const factories = builtLevels(company, 'factory');
  const productionEffect = departmentEffect(company, 'production');
  const techFactor = 1 + company.tech / 220;
  const base = hq * 20_000_000;
  const factoryCapacity = factories * 80_000_000 * techFactor * (0.7 + productionEffect * 0.4);
  const strikeMultiplier = world.effects
    .filter((effect) => !effect.companyId || effect.companyId === company.id)
    .reduce((total, effect) => total * effect.productionMultiplier, 1);
  return (base + factoryCapacity) * clamp(strikeMultiplier, 0.4, 1.6);
}

export function inventoryCapacityValue(company: Company): number {
  const logistics = builtLevels(company, 'logistics');
  return 300_000_000 + logistics * 600_000_000;
}

export function factoryCapacityRevenue(company: Company, world: WorldState): number {
  const value = productionCapacityValue(company, world);
  const marginRate = 1 / Math.max(0.35, 0.6);
  return value * marginRate * 30;
}

function normalizeShares(products: Product[]): number {
  const total = products.reduce((sum, product) => sum + Math.max(0.01, product.productionShare), 0);
  return total > 0 ? total : 1;
}

export function produceForCompany(company: Company, world: WorldState): void {
  if (company.bankrupt) return;
  const products = activeProducts(company);
  if (products.length === 0) return;

  const capacityValue = productionCapacityValue(company, world);
  const shareTotal = normalizeShares(products);
  const inventoryCap = inventoryCapacityValue(company);
  const targetDays = company.isPlayer ? Math.max(3, world.settings.targetInventoryDays) : 10;
  let cashBudget = Math.max(0, company.cash) * 0.75;

  for (const product of products) {
    const unitCost = productUnitCost(company, product, world);
    const share = Math.max(0.01, product.productionShare) / shareTotal;
    const capacityUnits = (capacityValue * share) / Math.max(1, unitCost);
    const targetStock = Math.max(0, product.dailyDemand * targetDays);
    const capUnits = Math.max(0, inventoryCap / Math.max(1, unitCost) - product.inventoryUnits);
    const planned = Math.min(capacityUnits, capUnits, Math.max(0, targetStock - product.inventoryUnits));
    const affordable = unitCost > 0 ? cashBudget / unitCost : 0;
    const units = Math.max(0, Math.min(planned, affordable));
    if (units <= 0) {
      product.productionUnits = 0;
      continue;
    }
    const cost = units * unitCost;
    cashBudget -= cost;
    product.productionUnits = units;
    product.inventoryUnits += units;
    const previousInventoryCost = Number.isFinite(product.inventoryCostBasis)
      ? Math.max(0, product.inventoryCostBasis ?? 0)
      : Math.max(0, product.inventoryUnits - units) * unitCost;
    product.inventoryCostBasis = previousInventoryCost + cost;
    company.currentMonth.unitsProduced += units;
    addCash(company, -cost, 'cogs', `${product.name} 생산 원가`, world.clock.day);
  }
}

export interface SalesResult {
  revenue: number;
  unitsSold: number;
  lostUnits: number;
}

export function sellProducts(company: Company, world: WorldState): SalesResult {
  let revenue = 0;
  let unitsSold = 0;
  let lostUnits = 0;
  if (company.bankrupt) return { revenue, unitsSold, lostUnits };

  for (const product of activeProducts(company)) {
    const unitCost = productUnitCost(company, product, world);
    const available = Math.max(0, product.inventoryUnits);
    const inventoryCostBasis = Number.isFinite(product.inventoryCostBasis)
      ? Math.max(0, product.inventoryCostBasis ?? 0)
      : available * unitCost;
    const averageInventoryCost = available > 0 ? inventoryCostBasis / available : unitCost;
    const demand = Math.max(0, product.dailyDemand);
    const sold = Math.min(available, demand);
    const lost = Math.max(0, demand - sold);

    const soldCost = Math.min(inventoryCostBasis, sold * averageInventoryCost);
    product.inventoryUnits = available - sold;
    product.inventoryCostBasis = Math.max(0, inventoryCostBasis - soldCost);
    product.soldUnits += sold;
    product.lostUnits = lost;
    if (sold > 0) {
      const saleRevenue = sold * product.price;
      product.revenueTotal += saleRevenue;
      product.costTotal += soldCost;
      company.currentMonth.revenue += saleRevenue;
      company.currentMonth.cogs += soldCost;
      company.currentMonth.unitsSold += sold;
      addCash(company, saleRevenue, 'revenue', `${product.name} 판매`, world.clock.day);
      revenue += saleRevenue;
      unitsSold += sold;
    }
    lostUnits += lost;
  }
  return { revenue, unitsSold, lostUnits };
}

export function updateBrandDaily(company: Company, world: WorldState): void {
  if (company.bankrupt) return;
  const marketing = departmentEffect(company, 'marketing');
  const spendScale = Math.sqrt(Math.max(0, company.marketingBudgetMonthly) / 100_000_000);
  const branchLevels = builtLevels(company, 'branch');
  const gain = 0.02 * (0.45 + marketing) * (0.5 + spendScale * 0.9) * (1 + branchLevels * 0.04);
  const headroom = clamp(1.15 - company.brand / 100, 0.12, 1.1);
  const decay = 0.006 + Math.max(0, company.brand - 65) * 0.0008 + (company.marketingBudgetMonthly < 20_000_000 ? 0.01 : 0);
  company.brand = clamp(company.brand + gain * headroom - decay, 2, 99);
  const targetReputation = clamp(42 + company.brand * 0.45 + company.patents * 0.4 + company.tech * 0.1, 0, 100);
  company.reputation = clamp(company.reputation + (targetReputation - company.reputation) * 0.004, 0, 100);
  const productBrandTarget = company.brand;
  for (const product of company.products) {
    if (product.status !== 'active') continue;
    product.brand += (productBrandTarget - product.brand) * 0.006;
  }
}

export function utilization(company: Company, world: WorldState): number {
  const products = activeProducts(company);
  if (products.length === 0) return 0;
  const capacity = productionCapacityValue(company, world);
  if (capacity <= 0) return 0;
  const used = products.reduce((total, product) => total + product.productionUnits * productUnitCost(company, product, world), 0);
  return clamp(used / capacity, 0, 1);
}

export function stockDays(company: Company): number {
  const products = activeProducts(company);
  if (products.length === 0) return 0;
  let days = 0;
  for (const product of products) {
    const daily = Math.max(1, product.dailyDemand);
    days += product.inventoryUnits / daily;
  }
  return days / products.length;
}
