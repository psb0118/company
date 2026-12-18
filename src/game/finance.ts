import type {
  Company,
  CreditRating,
  Facility,
  MonthAccumulator,
  MonthlyRecord,
  TransactionCategory,
  WorldState,
} from '../types/game';
import { CREDIT_RATINGS, HISTORY_MONTHS, TAX_RATE } from './constants';
import { FACILITIES, INDUSTRIES } from './data/industries';
import { clamp, makeId, monthLabel, sum } from './rng';
import { totalMonthlySalary, benefitsCostMonthly, payrollMonthly, departmentEffect } from './employees';

export function emptyMonthAccumulator(): MonthAccumulator {
  return {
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
}

export function addCash(
  company: Company,
  amount: number,
  category: TransactionCategory,
  memo: string,
  day: number,
): void {
  if (!Number.isFinite(amount) || amount === 0) return;
  company.cash += amount;
  company.ledger.push({
    id: makeId('tx'),
    day,
    category,
    amount,
    balanceAfter: company.cash,
    memo,
  });
  const maxEntries = company.isPlayer ? 1500 : 300;
  if (company.ledger.length > maxEntries) {
    company.ledger.splice(0, company.ledger.length - maxEntries);
  }
}

export function facilityMonthlyUpkeep(facility: Facility): number {
  return FACILITIES[facility.type].upkeepMonthly * (1 + (facility.level - 1) * 0.55);
}

export function totalMonthlyUpkeep(company: Company): number {
  return company.facilities
    .filter((facility) => facility.constructionDaysLeft === 0)
    .reduce((total, facility) => total + facilityMonthlyUpkeep(facility), 0);
}

export function productUnitCost(company: Company, product: { baseCost: number; industry: string }, world: WorldState): number {
  const logisticsLevels = company.facilities
    .filter((facility) => facility.type === 'logistics' && facility.constructionDaysLeft === 0)
    .reduce((total, facility) => total + facility.level, 0);
  let effectCost = 1;
  for (const effect of world.effects) {
    if (effect.companyId && effect.companyId !== company.id) continue;
    if (effect.industry && effect.industry !== product.industry) continue;
    effectCost *= effect.costMultiplier;
  }
  const logisticsEffect = departmentEffect(company, 'logistics');
  const exchangeFactor = 0.95 + clamp(world.economy.exchangeRate / 1320, 0.6, 1.6) * 0.05;
  const costMultiplier =
    world.economy.commodityIndex *
    exchangeFactor *
    effectCost *
    (1 - clamp(company.costReduction, 0, 0.45)) *
    (1 - logisticsLevels * 0.008) *
    (1 - clamp((logisticsEffect - 0.5) * 0.03, 0, 0.04));
  return Math.max(1, product.baseCost * costMultiplier * Math.max(0.01, world.economy.priceLevel ?? 1));
}

export function inventoryValue(company: Company, world: WorldState): number {
  return company.products.reduce((total, product) => {
    const fallbackValue = Math.max(0, product.inventoryUnits) * productUnitCost(company, product, world);
    const carryingValue = Number.isFinite(product.inventoryCostBasis)
      ? Math.max(0, product.inventoryCostBasis ?? 0)
      : fallbackValue;
    return total + carryingValue;
  }, 0);
}

export function fixedAssetsValue(company: Company): number {
  const value = company.facilities.reduce((total, facility) => {
    if (facility.constructionDaysLeft > 0) return total + facilityBuildProgressValue(company, facility);
    return total + facilityBookValue(facility);
  }, 0);
  return value;
}

function facilityBookValue(facility: Facility): number {
  return FACILITIES[facility.type].baseCost * facility.level * 0.7;
}

function facilityBuildProgressValue(company: Company, facility: Facility): number {
  void company;
  return facilityBookValue(facility) * 0.4;
}

export function totalAssets(company: Company, world: WorldState): number {
  return Math.max(0, company.cash) + inventoryValue(company, world) + fixedAssetsValue(company);
}

export function totalLiabilities(company: Company): number {
  // Negative cash is an overdraft liability, not an asset with a zero value.
  return Math.max(0, company.debt) + Math.max(0, -company.cash);
}

export function equityValue(company: Company, world: WorldState): number {
  return totalAssets(company, world) - totalLiabilities(company);
}

export function annualInterest(company: Company, world?: WorldState): number {
  const effectInterestDelta = world
    ? world.effects
        .filter((effect) => !effect.companyId || effect.companyId === company.id)
        .reduce((total, effect) => total + effect.interestDelta, 0)
    : 0;
  return company.loans.reduce(
    (total, loan) => total + loan.balance * Math.max(0, loan.rateAnnual + effectInterestDelta),
    0,
  );
}

export function creditRatingOf(company: Company, world: WorldState): CreditRating {
  if (company.bankrupt) return 'D';
  const equity = Math.max(1, equityValue(company, world));
  const scale = Math.max(equity, valuationOf(company, world) * 0.35);
  const debtRatio = totalLiabilities(company) / equity;
  const recent = company.monthly.slice(-12);
  const income = recent.length > 0 ? sum(recent.map((record) => record.netIncome)) : company.lastMonthlyNetIncome * 12;
  const currentAnnualInterest = annualInterest(company, world);
  const coverage = currentAnnualInterest > 0 ? income / currentAnnualInterest : income > 0 ? 6 : 0;
  let score = 0;
  if (debtRatio < 0.08) score += 3;
  else if (debtRatio < 0.25) score += 2;
  else if (debtRatio < 0.5) score += 1;
  else if (debtRatio > 1.2) score -= 2;
  else if (debtRatio > 0.8) score -= 1;

  if (coverage > 4) score += 3;
  else if (coverage > 2) score += 2;
  else if (coverage > 1) score += 1;
  else if (coverage < 0.5) score -= 2;
  else score -= 1;

  if (company.cash < 0) score -= 2;
  if (income < 0) score -= 1;
  score += (departmentEffect(company, 'finance') - 0.8) * 2;

  const order: CreditRating[] = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC'];
  let rating: CreditRating = 'CCC';
  if (score >= 5) rating = 'AAA';
  else if (score >= 4) rating = 'AA';
  else if (score >= 3) rating = 'A';
  else if (score >= 1) rating = 'BBB';
  else if (score >= 0) rating = 'BB';
  else if (score >= -1) rating = 'B';

  // Small companies cannot achieve top-tier credit ratings.
  const sizeCap: CreditRating =
    scale >= 5e12 ? 'AAA' : scale >= 1e12 ? 'AA' : scale >= 3e11 ? 'A' : scale >= 6e10 ? 'BBB' : 'BB';
  const ratingIndex = Math.max(order.indexOf(rating), order.indexOf(sizeCap));
  return order[ratingIndex] ?? 'CCC';
}

export function ratingTerms(rating: CreditRating): { maxDebtRatio: number; spread: number } {
  const found = CREDIT_RATINGS.find((item) => item.rating === rating);
  if (found) return { maxDebtRatio: found.maxDebtRatio, spread: found.spread };
  if (rating === 'D') return { maxDebtRatio: 0, spread: 0.2 };
  return CREDIT_RATINGS[CREDIT_RATINGS.length - 1];
}

export function borrowingLimit(company: Company, world: WorldState): number {
  if (company.bankrupt) return 0;
  const terms = ratingTerms(company.creditRating);
  const equity = Math.max(0, equityValue(company, world));
  return Math.max(0, equity * terms.maxDebtRatio - totalLiabilities(company));
}

export function loanInterestRate(company: Company, world: WorldState): number {
  const terms = ratingTerms(company.creditRating);
  // Economy rates are stored as percentage points; loan rates are decimal fractions.
  const inflationPremium = (Math.max(0, world.economy.inflation - 2) * 0.25) / 100;
  const baseRatePremium = (world.economy.interestRate * 0.3) / 100;
  const sizeDiscount = clamp(company.debt / 5e11, 0, 0.01);
  const financeDiscount = clamp((departmentEffect(company, 'finance') - 0.7) * 0.012, 0, 0.012);
  return clamp(
    0.028 + terms.spread + inflationPremium + baseRatePremium - sizeDiscount - financeDiscount,
    0.035,
    0.24,
  );
}

export function valuationOf(company: Company, world: WorldState): number {
  if (company.bankrupt) return 0;
  const recent = company.monthly.slice(-12);
  const annualRevenue = recent.length > 0 ? sum(recent.map((record) => record.revenue)) : company.lastMonthlyRevenue * 12;
  const annualNet = recent.length > 0 ? sum(recent.map((record) => record.netIncome)) : company.lastMonthlyNetIncome * 12;
  const equity = Math.max(0, equityValue(company, world));
  const growth = clamp(world.industries[company.industry].growthRate, -0.08, 0.12);
  const multiple = 9 + company.brand / 12 + company.tech / 14 + growth * 40;
  const earningsValue = annualNet > 0 ? annualNet * multiple : 0;
  const revenueValue = annualRevenue * (0.7 + company.brand / 180 + company.tech / 220);
  return Math.max(equity * 1.05, earningsValue, revenueValue, company.cash + fixedAssetsValue(company) * 0.3);
}

export function sharePriceOf(company: Company, world: WorldState): number {
  if (company.sharesOutstanding <= 0) return 0;
  return valuationOf(company, world) / company.sharesOutstanding;
}

export function performMonthlyClose(
  company: Company,
  world: WorldState,
  marketShare: number,
): MonthlyRecord {
  const month = company.currentMonth;
  const grossProfit = month.revenue - month.cogs;
  const operatingProfit = grossProfit - month.salaries - month.marketing - month.rnd - month.upkeep - month.other;
  const preTax = operatingProfit - month.interest;
  let taxable = preTax + company.taxLossCarryforward;
  let tax = 0;
  if (taxable > 0) {
    tax = taxable * TAX_RATE;
    company.taxLossCarryforward = 0;
  } else {
    company.taxLossCarryforward = Math.min(0, taxable);
  }
  month.tax = tax;
  addCash(company, -tax, 'tax', `${monthLabel(world.clock.day)} 법인세`, world.clock.day);

  const netIncome = preTax - tax;
  const record: MonthlyRecord = {
    ...month,
    month: Math.floor(world.clock.day / 30),
    label: monthLabel(world.clock.day),
    startDay: world.clock.day - 29,
    endDay: world.clock.day,
    grossProfit,
    operatingProfit,
    netIncome,
    cashEnd: company.cash,
    debtEnd: totalLiabilities(company),
    assetsEnd: totalAssets(company, world),
    equityEnd: equityValue(company, world),
    sharePrice: sharePriceOf(company, world),
    marketShare,
  };

  company.monthly.push(record);
  if (company.monthly.length > HISTORY_MONTHS) company.monthly.splice(0, company.monthly.length - HISTORY_MONTHS);
  company.lastMonthlyRevenue = month.revenue;
  company.lastMonthlyNetIncome = netIncome;
  company.currentMonth = emptyMonthAccumulator();
  company.creditRating = creditRatingOf(company, world);
  company.sharePrice = sharePriceOf(company, world);
  return record;
}

export function payrollDaily(company: Company): number {
  return payrollMonthly(company) / 30;
}

export function syncDebt(company: Company): void {
  company.debt = company.loans.reduce((total, loan) => total + Math.max(0, loan.balance), 0);
}

export function takeLoanFor(company: Company, amount: number, world: WorldState): { ok: boolean; message: string } {
  if (company.bankrupt) return { ok: false, message: '파산한 기업은 대출을 받을 수 없습니다.' };
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, message: '대출 금액이 올바르지 않습니다.' };
  }
  company.creditRating = creditRatingOf(company, world);
  const limit = borrowingLimit(company, world);
  if (amount < 100_000_000) return { ok: false, message: '최소 대출 금액은 1억원입니다.' };
  if (amount > limit) {
    return { ok: false, message: `대출 한도를 초과했습니다. 가능 금액: ${(limit / 1e8).toFixed(1)}억원` };
  }
  const rate = loanInterestRate(company, world);
  company.loans.push({
    id: makeId('loan'),
    principal: amount,
    balance: amount,
    rateAnnual: rate,
    takenDay: world.clock.day,
    termMonths: 36,
  });
  syncDebt(company);
  addCash(company, amount, 'loan', '은행 대출', world.clock.day);
  company.creditRating = creditRatingOf(company, world);
  return { ok: true, message: `${(amount / 1e8).toFixed(1)}억원을 연 ${(rate * 100).toFixed(2)}%로 대출받았습니다.` };
}

export function repayLoanFor(
  company: Company,
  loanId: string,
  amount: number,
  world: WorldState,
): { ok: boolean; message: string } {
  const loan = company.loans.find((item) => item.id === loanId);
  if (!loan) return { ok: false, message: '대출을 찾을 수 없습니다.' };
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, message: '상환 금액이 올바르지 않습니다.' };
  }
  const pay = Math.min(amount, loan.balance);
  if (company.cash < pay) return { ok: false, message: '상환할 현금이 부족합니다.' };
  addCash(company, -pay, 'repayment', '대출 상환', world.clock.day);
  loan.balance -= pay;
  if (loan.balance < 1_000_000) loan.balance = 0;
  company.loans = company.loans.filter((item) => item.balance > 0);
  syncDebt(company);
  company.creditRating = creditRatingOf(company, world);
  return { ok: true, message: `${(pay / 1e8).toFixed(1)}억원을 상환했습니다.` };
}

export function issueSharesFor(
  company: Company,
  ratio: number,
  world: WorldState,
): { ok: boolean; message: string } {
  if (company.bankrupt) return { ok: false, message: '파산한 기업은 주식을 발행할 수 없습니다.' };
  const clamped = clamp(ratio, 0.03, 0.3);
  if (!company.ipoDone && company.sharesOutstanding * sharePriceOf(company, world) < 1e11) {
    // Private placement is allowed even before IPO, at a discount.
  }
  const price = sharePriceOf(company, world) * 0.93;
  if (!Number.isFinite(price) || price <= 0) return { ok: false, message: '기업 가치가 산정되지 않았습니다.' };
  const newShares = Math.round(company.sharesOutstanding * clamped);
  const proceeds = newShares * price;
  company.sharesOutstanding += newShares;
  addCash(company, proceeds, 'equity', '신주 발행', world.clock.day);
  company.sharePrice = sharePriceOf(company, world);
  return { ok: true, message: `${(proceeds / 1e8).toFixed(1)}억원을 조달했습니다. (지분 희석 ${(clamped * 100).toFixed(1)}%)` };
}

export function ipoCompany(company: Company, world: WorldState): { ok: boolean; message: string } {
  if (company.bankrupt) return { ok: false, message: '파산한 기업은 상장할 수 없습니다.' };
  if (company.ipoDone) return { ok: false, message: '이미 상장된 기업입니다.' };
  const valuation = valuationOf(company, world);
  if (valuation < 3e11) {
    return { ok: false, message: `IPO 최소 기업가치는 3,000억원입니다. 현재 ${(valuation / 1e8).toFixed(0)}억원.` };
  }
  const raise = valuation * 0.15;
  const newShares = Math.round(company.sharesOutstanding * 0.18);
  company.sharesOutstanding += newShares;
  company.ipoDone = true;
  addCash(company, raise, 'equity', 'IPO 공모 자금', world.clock.day);
  company.sharePrice = sharePriceOf(company, world);
  return { ok: true, message: `IPO에 성공했습니다. ${(raise / 1e8).toFixed(0)}억원을 조달했습니다.` };
}

export function payDividendFor(company: Company, payoutRatio: number, world: WorldState): { ok: boolean; message: string } {
  if (company.bankrupt) return { ok: false, message: '파산한 기업은 배당할 수 없습니다.' };
  const recent = company.monthly.slice(-12);
  const annualNet = recent.reduce((total, record) => total + record.netIncome, 0);
  if (annualNet <= 0) return { ok: false, message: '최근 12개월 순이익이 없어 배당할 수 없습니다.' };
  const amount = Math.min(company.cash * 0.5, annualNet * clamp(payoutRatio, 0.05, 0.7));
  if (amount < 100_000_000) return { ok: false, message: '배당 가능 금액이 1억원 미만입니다.' };
  addCash(company, -amount, 'dividend', '주주 배당금', world.clock.day);
  company.brand = clamp(company.brand + 0.4, 0, 99);
  return { ok: true, message: `${(amount / 1e8).toFixed(1)}억원을 배당했습니다.` };
}

export function monthlyBurden(company: Company, world: WorldState): number {
  const salaries = totalMonthlySalary(company) + benefitsCostMonthly(company);
  const marketing = company.marketingBudgetMonthly;
  const rnd = sum(company.research.filter((project) => !project.completed).map((project) => project.budgetMonthly));
  const upkeep = totalMonthlyUpkeep(company);
  const interest = annualInterest(company, world) / 12;
  return salaries + marketing + rnd + upkeep + interest;
}
