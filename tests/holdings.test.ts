import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import {
  applySaleSettlement,
  applyStakePurchase,
  monthlyDividendOf,
  payHoldingDividends,
  refundStakePurchase,
  resolvePendingPurchase,
  stakePriceOf,
} from '../src/game/holdings';
import { createSaveDocument, validateSaveDocument } from '../src/game/schemas';
import type { WorldState } from '../src/types/game';

function newWorld(): WorldState {
  return createNewGame({
    companyName: '테스트',
    ceoName: '김',
    logoGlyph: '🏢',
    color: '#38bdf8',
    hqCity: '서울',
    industry: 'it',
    initialCapital: 10_000_000_000,
    description: '테스트 기업',
    strategy: 'growth',
    difficulty: 'normal',
  });
}

function player(world: WorldState) {
  const company = world.companies.find((item) => item.isPlayer);
  if (!company) throw new Error('플레이어 기업이 없습니다.');
  return company;
}

const purchase = {
  ownerUid: 'uid-other',
  ownerName: '이웃 CEO',
  companyName: '이웃 기업',
  industry: 'auto' as const,
  logoGlyph: '🚗',
  color: '#f97316',
  stakePercent: 25,
  price: 1_000_000_000,
  monthlyDividend: 20_000_000,
};

describe('stake market helpers', () => {
  it('prices a stake from the valuation with a broker fee', () => {
    expect(stakePriceOf(100_000_000_000, 25)).toBe(26_250_000_000);
    expect(stakePriceOf(0, 25)).toBe(0);
  });

  it('keeps dividends at zero for a loss-making company', () => {
    expect(monthlyDividendOf(-5_000_000_000, 25)).toBe(0);
    expect(monthlyDividendOf(120_000_000_000, 25)).toBe(2_500_000_000);
  });

  it('deducts the price and creates one holding', () => {
    const world = newWorld();
    const company = player(world);
    const before = company.cash;
    const result = applyStakePurchase(world, purchase);
    expect(result.ok).toBe(true);
    expect(company.cash).toBe(before - purchase.price);
    expect(world.holdings).toHaveLength(1);
    expect(world.holdings?.[0].companyName).toBe('이웃 기업');
  });

  it('tracks a pending purchase so it can be cancelled', () => {
    const world = newWorld();
    applyStakePurchase(world, purchase);
    expect(world.pendingPurchases).toHaveLength(1);
    expect(world.pendingPurchases?.[0].sellerUid).toBe('uid-other');
    expect(world.pendingPurchases?.[0].price).toBe(purchase.price);
  });

  it('refunds a cancelled purchase and removes the holding', () => {
    const world = newWorld();
    const company = player(world);
    const before = company.cash;
    applyStakePurchase(world, purchase);
    const refunded = refundStakePurchase(world, 'uid-other');
    expect(refunded.ok).toBe(true);
    expect(company.cash).toBe(before);
    expect(world.holdings).toHaveLength(0);
    expect(world.pendingPurchases).toHaveLength(0);
    expect(refundStakePurchase(world, 'uid-other').ok).toBe(false);
  });

  it('deducts dividends already paid from a refund', () => {
    const world = newWorld();
    const company = player(world);
    applyStakePurchase(world, purchase);
    world.clock.day = 30;
    payHoldingDividends(world);
    const beforeRefund = company.cash;
    const result = refundStakePurchase(world, 'uid-other');
    expect(result.ok).toBe(true);
    expect(company.cash - beforeRefund).toBe(purchase.price - purchase.monthlyDividend);
  });

  it('clears the pending marker but keeps the holding after settlement', () => {
    const world = newWorld();
    applyStakePurchase(world, purchase);
    resolvePendingPurchase(world, 'uid-other');
    expect(world.pendingPurchases).toHaveLength(0);
    expect(world.holdings).toHaveLength(1);
  });

  it('rejects a duplicate or unaffordable purchase', () => {
    const world = newWorld();
    expect(applyStakePurchase(world, purchase).ok).toBe(true);
    expect(applyStakePurchase(world, purchase).ok).toBe(false);
    expect(applyStakePurchase(world, { ...purchase, ownerUid: 'uid-2', price: 1e15 }).ok).toBe(false);
  });

  it('pays dividends once per month and decrements the remaining payments', () => {
    const world = newWorld();
    const company = player(world);
    applyStakePurchase(world, purchase);
    world.clock.day = 30;
    const before = company.cash;
    const first = payHoldingDividends(world);
    expect(first.total).toBe(purchase.monthlyDividend);
    expect(company.cash).toBe(before + purchase.monthlyDividend);
    expect(world.holdings?.[0].paymentsLeft).toBe(119);
    const second = payHoldingDividends(world);
    expect(second.total).toBe(0);
  });

  it('keeps the payment, holding and pending purchase in the save file', () => {
    const world = newWorld();
    const company = player(world);
    const before = company.cash;
    applyStakePurchase(world, purchase);
    const document = createSaveDocument(
      'autosave',
      world,
      { companyName: company.name, day: world.clock.day, cash: Math.round(company.cash), netWorth: 0 },
      '테스트',
    );
    const result = validateSaveDocument(JSON.parse(JSON.stringify(document)) as unknown);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const loadedCompany = result.world.companies.find((item) => item.isPlayer);
    expect(loadedCompany?.cash).toBe(before - purchase.price);
    expect(loadedCompany?.ledger.some((entry) => entry.category === 'acquisition')).toBe(true);
    expect(result.world.holdings).toHaveLength(1);
    expect(result.world.pendingPurchases).toHaveLength(1);
  });

  it('credits a settled sale to the seller', () => {
    const world = newWorld();
    const company = player(world);
    const before = company.cash;
    const result = applySaleSettlement(world, {
      buyerName: '구매자',
      companyName: company.name,
      price: 3_000_000_000,
      stakePercent: 10,
    });
    expect(result.ok).toBe(true);
    expect(company.cash).toBe(before + 3_000_000_000);
  });
});
