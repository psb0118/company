import { describe, expect, it, vi } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { applyStakePurchase, refundStakePurchase } from '../src/game/holdings';
import { runStakePurchase } from '../src/game/stakePurchase';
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

function steps(world: WorldState) {
  return {
    apply: vi.fn((current: WorldState) => applyStakePurchase(current, purchase)),
    save: vi.fn(async () => true),
    createOffer: vi.fn(async (): Promise<{ ok: boolean; error?: string }> => ({ ok: true })),
    refund: vi.fn((current: WorldState) => refundStakePurchase(current, purchase.ownerUid)),
  };
}

describe('stake purchase order', () => {
  it('saves my game before the seller gets an offer', async () => {
    const world = newWorld();
    const flow = steps(world);
    const outcome = await runStakePurchase(world, flow);

    expect(outcome.status).toBe('completed');
    expect(flow.save).toHaveBeenCalledTimes(1);
    expect(flow.createOffer).toHaveBeenCalledTimes(1);
    expect(flow.save.mock.invocationCallOrder[0]).toBeLessThan(flow.createOffer.mock.invocationCallOrder[0]);
    expect(flow.refund).not.toHaveBeenCalled();
  });

  it('creates no offer and undoes the payment when the save fails', async () => {
    const world = newWorld();
    const company = player(world);
    const before = company.cash;
    const flow = steps(world);
    flow.save.mockResolvedValue(false);

    const outcome = await runStakePurchase(world, flow);

    expect(outcome.status).toBe('not-saved');
    expect(flow.createOffer).not.toHaveBeenCalled();
    expect(flow.refund).toHaveBeenCalledTimes(1);
    expect(flow.save).toHaveBeenCalledTimes(2);
    expect(company.cash).toBe(before);
    expect(world.holdings).toHaveLength(0);
    expect(world.pendingPurchases).toHaveLength(0);
  });

  it('keeps the pending record when only the offer fails', async () => {
    const world = newWorld();
    const company = player(world);
    const before = company.cash;
    const flow = steps(world);
    flow.createOffer.mockResolvedValue({ ok: false, error: 'offline' });

    const outcome = await runStakePurchase(world, flow);

    expect(outcome).toEqual({ status: 'offer-failed', error: 'offline' });
    expect(flow.refund).not.toHaveBeenCalled();
    expect(flow.save).toHaveBeenCalledTimes(1);
    expect(company.cash).toBe(before - purchase.price);
    expect(world.pendingPurchases).toHaveLength(1);
  });

  it('does not save or create an offer when the purchase is rejected', async () => {
    const world = newWorld();
    const flow = steps(world);
    flow.apply.mockReturnValue({ ok: false, message: '이미 보유 중입니다.' });

    const outcome = await runStakePurchase(world, flow);

    expect(outcome).toEqual({ status: 'rejected', message: '이미 보유 중입니다.' });
    expect(flow.save).not.toHaveBeenCalled();
    expect(flow.createOffer).not.toHaveBeenCalled();
    expect(flow.refund).not.toHaveBeenCalled();
  });
});
