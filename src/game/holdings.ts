import type { Holding, IndustryId, PendingPurchase, WorldState } from '../types/game';
import { addCash } from './finance';
import { addNews } from './news';
import { makeId } from './rng';

/** Dividends from a bought stake are paid for 120 months (10 game years). */
export const HOLDING_PAYMENT_MONTHS = 120;

export function holdingsOf(world: WorldState): Holding[] {
  return world.holdings ?? [];
}

export function pendingPurchasesOf(world: WorldState): PendingPurchase[] {
  return world.pendingPurchases ?? [];
}

/** Price for a stake in another player's company. The 5% is the broker fee. */
export function stakePriceOf(valuation: number, stakePercent: number): number {
  if (!Number.isFinite(valuation) || valuation <= 0) return 0;
  return Math.round(valuation * (stakePercent / 100) * 1.05);
}

/**
 * Dividend is fixed from the seller's results at purchase time. Live player
 * results are not available to the buyer's save, so the payment is a snapshot.
 */
export function monthlyDividendOf(netAnnual: number, stakePercent: number): number {
  if (!Number.isFinite(netAnnual) || netAnnual <= 0) return 0;
  return Math.max(0, Math.round((netAnnual * (stakePercent / 100)) / 12));
}

export interface StakePurchase {
  ownerUid: string;
  ownerName: string;
  companyName: string;
  industry: IndustryId;
  logoGlyph: string;
  color: string;
  stakePercent: number;
  price: number;
  monthlyDividend: number;
}

export function applyStakePurchase(world: WorldState, purchase: StakePurchase): { ok: boolean; message: string } {
  const player = world.companies.find((company) => company.isPlayer);
  if (!player || player.bankrupt) return { ok: false, message: '경영할 수 있는 기업이 없습니다.' };
  if (holdingsOf(world).some((holding) => holding.ownerUid === purchase.ownerUid)) {
    return { ok: false, message: '이미 이 기업의 지분을 보유하고 있습니다.' };
  }
  if (purchase.price <= 0) return { ok: false, message: '인수 가격이 올바르지 않습니다.' };
  if (player.cash < purchase.price) return { ok: false, message: '인수 자금이 부족합니다.' };

  addCash(player, -purchase.price, 'acquisition', `${purchase.companyName} 지분 ${purchase.stakePercent}%`, world.clock.day);
  const holding: Holding = {
    id: makeId('hold'),
    ownerUid: purchase.ownerUid,
    ownerName: purchase.ownerName,
    companyName: purchase.companyName,
    industry: purchase.industry,
    logoGlyph: purchase.logoGlyph,
    color: purchase.color,
    stakePercent: purchase.stakePercent,
    invested: purchase.price,
    monthlyDividend: purchase.monthlyDividend,
    paymentsLeft: HOLDING_PAYMENT_MONTHS,
    lastPaidMonth: Math.floor(world.clock.day / 30),
    acquiredDay: world.clock.day,
  };
  world.holdings = [...holdingsOf(world), holding];
  world.pendingPurchases = [
    ...pendingPurchasesOf(world).filter((item) => item.sellerUid !== purchase.ownerUid),
    {
      id: purchase.ownerUid,
      sellerUid: purchase.ownerUid,
      sellerName: purchase.ownerName,
      companyName: purchase.companyName,
      stakePercent: purchase.stakePercent,
      price: purchase.price,
      monthlyDividend: purchase.monthlyDividend,
      createdAt: new Date().toISOString(),
    },
  ];
  addNews(
    world,
    'market',
    `${player.name}, ${purchase.companyName} 지분 ${purchase.stakePercent}% 인수`,
    `${purchase.ownerName}의 기업 지분을 인수했습니다. 매수 시점 실적 기준으로 월 배당을 받습니다.`,
    2,
  );
  return { ok: true, message: `${purchase.companyName} 지분 ${purchase.stakePercent}%를 인수했습니다.` };
}

/** Keeps the holding and clears the pending marker after the seller settles. */
export function resolvePendingPurchase(world: WorldState, sellerUid: string): void {
  world.pendingPurchases = pendingPurchasesOf(world).filter((item) => item.sellerUid !== sellerUid);
}

/**
 * Cancels a pending purchase and returns the money. Dividends already paid are
 * deducted, so a buyer cannot profit from a cancel.
 */
export function refundStakePurchase(world: WorldState, sellerUid: string): { ok: boolean; message: string } {
  const player = world.companies.find((company) => company.isPlayer);
  if (!player) return { ok: false, message: '경영할 수 있는 기업이 없습니다.' };
  const pending = pendingPurchasesOf(world).find((item) => item.sellerUid === sellerUid);
  if (!pending) return { ok: false, message: '인수 신청 내역이 없습니다.' };
  const holding = holdingsOf(world).find((item) => item.ownerUid === sellerUid);
  const paidMonths = holding ? HOLDING_PAYMENT_MONTHS - holding.paymentsLeft : 0;
  const dividends = holding ? paidMonths * holding.monthlyDividend : 0;
  const refund = Math.max(0, pending.price - dividends);

  world.pendingPurchases = pendingPurchasesOf(world).filter((item) => item.sellerUid !== sellerUid);
  world.holdings = holdingsOf(world).filter((item) => item.ownerUid !== sellerUid);
  addCash(player, refund, 'other', `${pending.companyName} 지분 인수 취소 환불`, world.clock.day);
  addNews(
    world,
    'market',
    `${player.name}, ${pending.companyName} 지분 인수 취소`,
    `인수 대금 ${formatRefund(refund)}을 돌려받았습니다.`,
    1,
  );
  return { ok: true, message: `${pending.companyName} 인수를 취소하고 ${formatRefund(refund)}을 돌려받았습니다.` };
}

function formatRefund(amount: number): string {
  if (amount >= 1e8) return `${(amount / 1e8).toFixed(1)}억원`;
  return `${Math.round(amount / 1e4).toLocaleString('ko-KR')}만원`;
}

export interface SaleSettlement {
  buyerName: string;
  companyName: string;
  price: number;
  stakePercent: number;
}

/** Credits the sale price to the seller. The Firestore offer is marked settled first. */
export function applySaleSettlement(world: WorldState, sale: SaleSettlement): { ok: boolean; message: string } {
  const player = world.companies.find((company) => company.isPlayer);
  if (!player || player.bankrupt) return { ok: false, message: '경영할 수 있는 기업이 없습니다.' };
  if (!Number.isFinite(sale.price) || sale.price <= 0) return { ok: false, message: '판매 금액이 올바르지 않습니다.' };
  addCash(player, sale.price, 'sale-asset', `지분 ${sale.stakePercent}% 매각 (${sale.buyerName})`, world.clock.day);
  addNews(
    world,
    'market',
    `${player.name}, ${sale.buyerName}에게 지분 ${sale.stakePercent}% 매각`,
    `${sale.companyName} 지분 매각 대금 ${(sale.price / 1e8).toFixed(1)}억원이 입금되었습니다.`,
    2,
  );
  return { ok: true, message: `${sale.buyerName}에게 지분 ${sale.stakePercent}%를 매각해 ${(sale.price / 1e8).toFixed(1)}억원을 받았습니다.` };
}

export interface DividendResult {
  total: number;
  holders: number;
}

/** Pays one month of dividends per holding. Called from the monthly settlement. */
export function payHoldingDividends(world: WorldState): DividendResult {
  const player = world.companies.find((company) => company.isPlayer);
  if (!player || player.bankrupt) return { total: 0, holders: 0 };
  const monthIndex = Math.floor(world.clock.day / 30);
  let total = 0;
  let holders = 0;
  for (const holding of world.holdings ?? []) {
    if (holding.paymentsLeft <= 0) continue;
    if (holding.lastPaidMonth >= monthIndex) continue;
    holding.lastPaidMonth = monthIndex;
    holding.paymentsLeft -= 1;
    if (holding.monthlyDividend > 0) {
      addCash(player, holding.monthlyDividend, 'other', `${holding.companyName} 지분 배당`, world.clock.day);
      total += holding.monthlyDividend;
      holders += 1;
    }
  }
  return { total, holders };
}
