import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { applyStakePurchase } from '../src/game/holdings';
import { decidePurchaseAction, reconcilePurchasesWith } from '../src/game/purchaseReconcile';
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
  ownerUid: 'uid-seller',
  ownerName: '판매자',
  companyName: '판매 기업',
  industry: 'auto' as const,
  logoGlyph: '🚗',
  color: '#f97316',
  stakePercent: 25,
  price: 1_000_000_000,
  monthlyDividend: 20_000_000,
};

describe('purchase reconcile decision', () => {
  it('refunds only when the offer is missing or refused', () => {
    expect(decidePurchaseAction({ ok: false, offer: null })).toBe('skip');
    expect(decidePurchaseAction({ ok: true, offer: null })).toBe('refund');
    expect(decidePurchaseAction({ ok: true, offer: { status: 'pending' } })).toBe('keep');
    expect(decidePurchaseAction({ ok: true, offer: { status: 'settled' } })).toBe('complete');
    expect(decidePurchaseAction({ ok: true, offer: { status: 'refused' } })).toBe('refund');
  });

  it('refunds a saved purchase when no offer exists', async () => {
    const world = newWorld();
    const company = player(world);
    const before = company.cash;
    applyStakePurchase(world, purchase);

    const result = await reconcilePurchasesWith(world, { lookup: async () => ({ ok: true, offer: null }) });

    expect(result).toEqual({ refunded: 1, refundTotal: purchase.price, completed: 0 });
    expect(company.cash).toBe(before);
    expect(world.holdings).toHaveLength(0);
    expect(world.pendingPurchases).toHaveLength(0);
  });

  it('does not refund when the offer read failed', async () => {
    const world = newWorld();
    const company = player(world);
    applyStakePurchase(world, purchase);
    const afterPayment = company.cash;

    const result = await reconcilePurchasesWith(world, { lookup: async () => ({ ok: false, offer: null }) });

    expect(result).toEqual({ refunded: 0, refundTotal: 0, completed: 0 });
    expect(company.cash).toBe(afterPayment);
    expect(world.holdings).toHaveLength(1);
    expect(world.pendingPurchases).toHaveLength(1);
  });

  it('keeps the holding but clears the marker when the seller settled', async () => {
    const world = newWorld();
    const company = player(world);
    applyStakePurchase(world, purchase);
    const afterPayment = company.cash;

    const result = await reconcilePurchasesWith(world, { lookup: async () => ({ ok: true, offer: { status: 'settled' } }) });

    expect(result).toEqual({ refunded: 0, refundTotal: 0, completed: 1 });
    expect(company.cash).toBe(afterPayment);
    expect(world.holdings).toHaveLength(1);
    expect(world.pendingPurchases).toHaveLength(0);
  });

  it('refunds a refused offer', async () => {
    const world = newWorld();
    const company = player(world);
    const before = company.cash;
    applyStakePurchase(world, purchase);

    const result = await reconcilePurchasesWith(world, { lookup: async () => ({ ok: true, offer: { status: 'refused' } }) });

    expect(result.refunded).toBe(1);
    expect(company.cash).toBe(before);
    expect(world.holdings).toHaveLength(0);
  });

  it('keeps a pending offer untouched', async () => {
    const world = newWorld();
    applyStakePurchase(world, purchase);

    const result = await reconcilePurchasesWith(world, { lookup: async () => ({ ok: true, offer: { status: 'pending' } }) });

    expect(result).toEqual({ refunded: 0, refundTotal: 0, completed: 0 });
    expect(world.holdings).toHaveLength(1);
    expect(world.pendingPurchases).toHaveLength(1);
  });

  it('handles several purchases with different states', async () => {
    const world = newWorld();
    applyStakePurchase(world, purchase);
    applyStakePurchase(world, { ...purchase, ownerUid: 'uid-2', companyName: '두 번째 기업', price: 2_000_000_000 });
    applyStakePurchase(world, { ...purchase, ownerUid: 'uid-3', companyName: '세 번째 기업', price: 3_000_000_000 });
    const lookups: Record<string, { ok: boolean; offer: { status: 'pending' | 'settled' | 'refused' } | null }> = {
      'uid-seller': { ok: true, offer: null },
      'uid-2': { ok: true, offer: { status: 'settled' } },
      'uid-3': { ok: true, offer: { status: 'pending' } },
    };

    const result = await reconcilePurchasesWith(world, { lookup: async (sellerUid) => lookups[sellerUid] });

    expect(result).toEqual({ refunded: 1, refundTotal: purchase.price, completed: 1 });
    expect(world.holdings).toHaveLength(2);
    expect((world.pendingPurchases ?? []).map((item) => item.sellerUid)).toEqual(['uid-3']);
  });
});
