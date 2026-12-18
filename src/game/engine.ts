import type { AnnualRecord, Company, IndustryId, WorldState } from '../types/game';
import { DAYS_PER_MONTH, INDUSTRY_IDS } from './constants';
import { INDUSTRIES } from './data/industries';
import { addCash, creditRatingOf, equityValue, payrollDaily, performMonthlyClose, productUnitCost, sharePriceOf, totalAssets, totalLiabilities, totalMonthlyUpkeep } from './finance';
import { departmentEffect, hrSatisfactionDrift, updateSatisfactionMonthly } from './employees';
import { companyRelativeShare, recomputeMarket } from './market';
import { produceForCompany, sellProducts, updateBrandDaily } from './production';
import { progressResearch } from './research';
import { progressConstruction, cityDevelopmentIndex } from './city';
import { decayEffects, maybeRunDailyEvent, maybeRunMonthlyEvent } from './events';
import { currentReferencePrice, updateEconomyDaily, updateEconomyMonthly } from './economy';
import { runAIDecisions, updateAICashDistress, declareBankruptcy } from './ai';
import { addNews } from './news';
import { payHoldingDividends } from './holdings';
import { clamp, monthLabel } from './rng';

const MAX_DAYS_PER_CALL = 3650;

export class GameEngine {
  world: WorldState;

  constructor(world: WorldState) {
    this.world = world;
    reconcileWorld(world);
  }

  get player(): Company | undefined {
    return this.world.companies.find((company) => company.isPlayer);
  }

  isPlayerBankrupt(): boolean {
    return !!this.player?.bankrupt;
  }

  stepDay(): void {
    const world = this.world;
    if (!this.player || this.player.bankrupt) {
      world.clock.paused = true;
      world.clock.speed = 0;
      return;
    }
    const day = (world.clock.day += 1);

    updateEconomyDaily(world);
    this.updateIndustriesDaily(world);

    for (const company of world.companies) {
      if (company.bankrupt) continue;
      this.accrueDailyCosts(company, world);
      progressConstruction(company, world);
      progressResearch(company, world);
      updateBrandDaily(company, world);
      produceForCompany(company, world);
    }

    recomputeMarket(world);

    for (const company of world.companies) {
      if (company.bankrupt) continue;
      sellProducts(company, world);
    }

    // Existing effects apply for the full current day before their remaining duration decreases.
    decayEffects(world);
    this.checkPlayerDistress();

    if (day % DAYS_PER_MONTH === 0) {
      this.monthlySettlement();
    }
    if (day % 360 === 0) {
      this.annualSettlement();
    }

    // Track AI liquidity after all daily and month-end cash movements, including tax settlement.
    updateAICashDistress(world);

    // Competitors make independent decisions after financial statements close.
    runAIDecisions(world);

    maybeRunDailyEvent(world);

    world.stats.daysSimulated += 1;
    world.stats.totalEmployees = world.companies.reduce((total, company) => total + company.employees.length, 0);
    world.stats.totalFacilities = world.companies.reduce((total, company) => total + company.facilities.length, 0);
    world.stats.cityDevelopment = cityDevelopmentIndex(world);
  }

  stepDays(days: number): void {
    const count = clamp(Math.floor(days), 0, MAX_DAYS_PER_CALL);
    for (let index = 0; index < count; index += 1) {
      if (this.isPlayerBankrupt()) break;
      this.stepDay();
    }
  }

  private updateIndustriesDaily(world: WorldState): void {
    for (const industryId of INDUSTRY_IDS) {
      const state = world.industries[industryId];
      // growthRate is an effective annual rate; convert it to an equivalent daily compound rate.
      state.marketSize = Math.max(1e12, state.marketSize * Math.pow(1 + state.growthRate, 1 / 360));
      state.demandIndex = clamp(0.7 + world.economy.consumerConfidence / 140, 0.5, 1.4);
    }
  }

  private accrueDailyCosts(company: Company, world: WorldState): void {
    const day = world.clock.day;
    const salaries = payrollDaily(company) + (company.employees.length > 0 ? company.employees.length * 15_000 : 0);
    if (salaries > 0) {
      addCash(company, -salaries, 'salary', '인건비', day);
      company.currentMonth.salaries += salaries;
    }

    const marketing = company.marketingBudgetMonthly / 30;
    if (marketing > 0) {
      addCash(company, -marketing, 'marketing', '마케팅비', day);
      company.currentMonth.marketing += marketing;
    }

    const research = company.research.filter((project) => !project.completed);
    const rnd = research.reduce((total, project) => total + project.budgetMonthly / 30, 0);
    if (rnd > 0) {
      addCash(company, -rnd, 'rnd', '연구개발비', day);
      company.currentMonth.rnd += rnd;
    }

    const upkeep = totalMonthlyUpkeep(company) / 30;
    if (upkeep > 0) {
      addCash(company, -upkeep, 'upkeep', '시설 유지비', day);
      company.currentMonth.upkeep += upkeep;
    }

    const effectInterestDelta = world.effects
      .filter((effect) => !effect.companyId || effect.companyId === company.id)
      .reduce((total, effect) => total + effect.interestDelta, 0);
    const interest = company.loans.reduce(
      (total, loan) => total + (loan.balance * Math.max(0, loan.rateAnnual + effectInterestDelta)) / 360,
      0,
    );
    if (interest > 0) {
      addCash(company, -interest, 'interest', '이자 비용', day);
      company.currentMonth.interest += interest;
    }
  }

  private monthlySettlement(): void {
    const world = this.world;
    for (const company of world.companies) {
      if (company.bankrupt) continue;
      const share = companyRelativeShare(world, company, company.industry);
      performMonthlyClose(company, world, share);
      updateSatisfactionMonthly(company, hrSatisfactionDrift(company, world));
      company.creditRating = creditRatingOf(company, world);
      company.sharePrice = sharePriceOf(company, world);
      company.lastMonthlyRevenue = company.monthly[company.monthly.length - 1]?.revenue ?? company.lastMonthlyRevenue;
      company.lastMonthlyNetIncome = company.monthly[company.monthly.length - 1]?.netIncome ?? company.lastMonthlyNetIncome;
    }

    // AI decisions run once per simulated day in stepDay(), after settlement.
    updateEconomyMonthly(world);
    maybeRunMonthlyEvent(world);

    const player = this.player;
    if (player && !player.bankrupt) {
      payHoldingDividends(world);
      const record = player.monthly[player.monthly.length - 1];
      if (record) {
        if (record.netIncome < 0) {
          addNews(
            world,
            'finance',
            `${player.name}, ${record.label} 적자 기록`,
            `영업이익 ${(record.operatingProfit / 1e8).toFixed(1)}억원, 순손실 ${(record.netIncome / 1e8).toFixed(1)}억원.`,
            1,
          );
        }
        if (record.revenue >= 1e12 && record.revenue - 1e12 < 1e10) {
          addNews(world, 'company', `${player.name}, 월 매출 1조원 돌파`, `${monthLabel(world.clock.day)} 매출 ${(record.revenue / 1e12).toFixed(2)}조원을 기록했습니다.`, 3);
        }
      }
    }
  }

  private annualSettlement(): void {
    const world = this.world;
    const yearIndex = Math.floor(world.clock.day / 360);
    for (const company of world.companies) {
      if (company.bankrupt) continue;
      const records = company.monthly.slice(-12);
      if (records.length === 0) continue;
      const annual: AnnualRecord = {
        year: 2026 + Math.max(0, yearIndex - 1),
        label: `${2026 + Math.max(0, yearIndex - 1)}년 결산`,
        revenue: records.reduce((total, record) => total + record.revenue, 0),
        operatingProfit: records.reduce((total, record) => total + record.operatingProfit, 0),
        netIncome: records.reduce((total, record) => total + record.netIncome, 0),
        cash: company.cash,
        equity: equityValue(company, world),
        employees: company.employees.length,
        marketShare: companyRelativeShare(world, company, company.industry),
      };
      company.annual.push(annual);
      if (company.annual.length > 10) company.annual.shift();
      if (company.isPlayer) {
        addNews(
          world,
          'finance',
          `${company.name}, ${annual.year}년 연간 결산`,
          `연매출 ${(annual.revenue / 1e8).toFixed(0)}억원, 영업이익 ${(annual.operatingProfit / 1e8).toFixed(0)}억원, 순이익 ${(annual.netIncome / 1e8).toFixed(0)}억원.`,
          3,
        );
      }
    }
  }

  private checkPlayerDistress(): void {
    const player = this.player;
    if (!player || player.bankrupt) return;
    if (player.cash < 0) player.cashNegativeDays += 1;
    else player.cashNegativeDays = 0;
    const negativeEquity = equityValue(player, this.world) < 0;
    const insolventForLong = player.cashNegativeDays >= 90 && totalLiabilities(player) > totalAssets(player, this.world) * 0.9;
    const bankrupt = player.cashNegativeDays >= 120 && (negativeEquity || insolventForLong);
    if (bankrupt) {
      declareBankruptcy(player, this.world);
      this.world.clock.paused = true;
      this.world.clock.speed = 0;
    }

    if (player.cash < 0 && player.cashNegativeDays === 1) {
      addNews(this.world, 'finance', `${player.name}, 마이너스 통장 발생`, '현금이 부족합니다. 대출이나 비용 구조 조정이 필요합니다.', 2);
    }
    if (player.cashNegativeDays === 30) {
      addNews(this.world, 'finance', `${player.name}, 유동성 위기 경고`, '현금 부족이 30일 지속되었습니다. 파산 위험이 있습니다.', 3);
    }
  }
}

/** Fills missing fields so older or partially corrupt saves stay playable. */
export function reconcileWorld(world: WorldState): WorldState {
  world.effects = world.effects ?? [];
  world.news = world.news ?? [];
  world.holdings = world.holdings ?? [];
  world.pendingPurchases = world.pendingPurchases ?? [];
  world.settings = world.settings ?? {
    autoSaveEnabled: true,
    autoSaveEveryDays: 10,
    notifications: true,
    targetInventoryDays: 12,
  };
  world.settings.targetInventoryDays = world.settings.targetInventoryDays ?? 12;
  world.stats = world.stats ?? {
    totalEmployees: 0,
    totalFacilities: 0,
    cityDevelopment: 0,
    lastAutoSaveDay: 0,
    daysSimulated: 0,
  };
  world.economy.history = world.economy.history ?? [];
  world.market = world.market ?? ({} as WorldState['market']);

  for (const industryId of INDUSTRY_IDS) {
    if (!world.industries[industryId]) {
      const def = INDUSTRIES[industryId];
      world.industries[industryId] = {
        id: industryId,
        marketSize: def.marketSize,
        growthRate: 0.02,
        demandIndex: 1,
        avgPrice: def.referencePrice,
      };
    }
    if (!world.market[industryId]) {
      world.market[industryId] = {
        industry: industryId as IndustryId,
        dailyRevenue: 0,
        totalShareTracked: 0,
        entries: [],
        updatedDay: world.clock.day,
      };
    }
  }

  if (!Number.isFinite(world.economy.priceLevel) || world.economy.priceLevel <= 0) {
    const averageRatio =
      INDUSTRY_IDS.reduce((total, industryId) => {
        const referencePrice = INDUSTRIES[industryId].referencePrice;
        const price = world.industries[industryId].avgPrice;
        return total + (Number.isFinite(price) && price > 0 ? price / referencePrice : 1);
      }, 0) / INDUSTRY_IDS.length;
    world.economy.priceLevel = clamp(averageRatio, 0.1, 10);
  }

  for (const company of world.companies) {
    company.employees = company.employees ?? [];
    company.facilities = company.facilities ?? [];
    company.research = company.research ?? [];
    company.loans = company.loans ?? [];
    company.ledger = company.ledger ?? [];
    company.monthly = company.monthly ?? [];
    company.annual = company.annual ?? [];
    company.products = (company.products ?? []).map((product) => ({
      ...product,
      dailyDemand: Number.isFinite(product.dailyDemand) ? product.dailyDemand : 0,
      marketShare: Number.isFinite(product.marketShare) ? product.marketShare : 0,
      relativeShare: Number.isFinite(product.relativeShare) ? product.relativeShare : 0,
      inventoryCostBasis: Number.isFinite(product.inventoryCostBasis)
        ? Math.max(0, product.inventoryCostBasis ?? 0)
        : Math.max(0, product.inventoryUnits) * productUnitCost(company, product, world),
    }));
    company.cashNegativeDays = company.cashNegativeDays ?? 0;
    company.benefitsRate = company.benefitsRate ?? 0.08;
    company.dividendPayoutRate = company.dividendPayoutRate ?? 0.1;
    company.currentMonth = company.currentMonth ?? {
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
    };
    company.sharePrice = Number.isFinite(company.sharePrice) ? company.sharePrice : 0;
    company.tech = clamp(company.tech ?? 20, 0, 100);
    company.brand = clamp(company.brand ?? 10, 0, 100);
    company.reputation = clamp(company.reputation ?? 50, 0, 100);
    company.departmentTargets = company.departmentTargets ?? {
      executive: 2,
      hr: 2,
      rnd: 4,
      production: 4,
      marketing: 2,
      sales: 2,
      finance: 1,
      strategy: 1,
      logistics: 1,
    };
    for (const product of company.products) {
      if (!Number.isFinite(product.price) || product.price <= 0) product.price = currentReferencePrice(world, product.industry);
    }
  }

  for (const effect of world.effects) {
    effect.productionMultiplier = Number.isFinite(effect.productionMultiplier) ? effect.productionMultiplier : 1;
    effect.demandMultiplier = Number.isFinite(effect.demandMultiplier) ? effect.demandMultiplier : 1;
    effect.costMultiplier = Number.isFinite(effect.costMultiplier) ? effect.costMultiplier : 1;
    // Migrate legacy persisted rate-event deltas to decimal annual-rate units.
    if (Number.isFinite(effect.interestDelta) && Math.abs(effect.interestDelta) > 0.05) {
      effect.interestDelta /= 100;
    }
  }

  return world;
}

export function playerMonthlyStatement(company: Company) {
  return company.monthly[company.monthly.length - 1] ?? null;
}

export function playerUnitCost(company: Company, productId: string, world: WorldState): number {
  const product = company.products.find((item) => item.id === productId);
  if (!product) return 0;
  return productUnitCost(company, product, world);
}

export function departmentPerformance(company: Company) {
  const entries = Object.entries(company.departmentTargets ?? {}).map(([department]) => ({
    department,
    effect: departmentEffect(company, department as Company['employees'][number]['department']),
  }));
  return entries;
}
