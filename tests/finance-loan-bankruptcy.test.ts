import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { GameEngine } from '../src/game/engine';
import {
  borrowingLimit,
  creditRatingOf,
  repayLoanFor,
  takeLoanFor,
} from '../src/game/finance';
import { acquireCompany, acquisitionPrice, canAcquire } from '../src/game/ma';

function makeWorld() {
  return createNewGame({
    companyName: '재무 경계 테스트',
    ceoName: '테스트',
    logoGlyph: 'T',
    color: '#38bdf8',
    hqCity: '서울',
    industry: 'it',
    initialCapital: 500_000_000_000,
    description: '재무 경계 테스트',
    strategy: 'growth',
    difficulty: 'normal',
  });
}

function playerOf(world: ReturnType<typeof makeWorld>) {
  const player = world.companies.find((company) => company.isPlayer);
  if (!player) throw new Error('player missing');
  return player;
}

describe('loan and solvency boundaries', () => {
  it('accepts the exact borrowing limit and rejects one unit above it', () => {
    const exactWorld = makeWorld();
    const exactPlayer = playerOf(exactWorld);
    exactPlayer.creditRating = creditRatingOf(exactPlayer, exactWorld);
    const exactLimit = borrowingLimit(exactPlayer, exactWorld);
    expect(exactLimit).toBeGreaterThan(100_000_000);

    const exactResult = takeLoanFor(exactPlayer, exactLimit, exactWorld);
    expect(exactResult.ok).toBe(true);
    expect(exactPlayer.debt).toBeCloseTo(exactLimit, 0);

    const overLimitWorld = makeWorld();
    const overLimitPlayer = playerOf(overLimitWorld);
    overLimitPlayer.creditRating = creditRatingOf(overLimitPlayer, overLimitWorld);
    const overLimit = borrowingLimit(overLimitPlayer, overLimitWorld) + 1;
    const overLimitResult = takeLoanFor(overLimitPlayer, overLimit, overLimitWorld);
    expect(overLimitResult.ok).toBe(false);
    expect(overLimitPlayer.loans).toHaveLength(0);
  });

  it('enforces the one-hundred-million minimum loan amount', () => {
    const world = makeWorld();
    const player = playerOf(world);

    expect(takeLoanFor(player, 99_999_999, world).ok).toBe(false);
    expect(takeLoanFor(player, 100_000_000, world).ok).toBe(true);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1])(
    'rejects invalid loan amount %s without changing financial state',
    (amount) => {
      const world = makeWorld();
      const player = playerOf(world);
      const beforeCash = player.cash;
      const beforeDebt = player.debt;
      const beforeLoans = player.loans.length;

      expect(takeLoanFor(player, amount, world).ok).toBe(false);
      expect(player.cash).toBe(beforeCash);
      expect(player.debt).toBe(beforeDebt);
      expect(player.loans).toHaveLength(beforeLoans);
    },
  );

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 0])(
    'rejects invalid repayment amount %s without changing the loan',
    (amount) => {
      const world = makeWorld();
      const player = playerOf(world);
      player.loans = [{
        id: 'boundary-loan',
        principal: 1_000_000_000,
        balance: 1_000_000_000,
        rateAnnual: 0.06,
        takenDay: 0,
        termMonths: 36,
      }];
      player.debt = 1_000_000_000;
      const beforeCash = player.cash;

      expect(repayLoanFor(player, 'boundary-loan', amount, world).ok).toBe(false);
      expect(player.loans[0]?.balance).toBe(1_000_000_000);
      expect(player.debt).toBe(1_000_000_000);
      expect(player.cash).toBe(beforeCash);
    },
  );

  it('allows repayment up to the remaining loan balance and removes a fully repaid loan', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.loans = [{
      id: 'boundary-loan',
      principal: 1_000_000_000,
      balance: 1_000_000_000,
      rateAnnual: 0.06,
      takenDay: 0,
      termMonths: 36,
    }];
    player.debt = 1_000_000_000;

    const result = repayLoanFor(player, 'boundary-loan', 1_500_000_000, world);
    expect(result.ok).toBe(true);
    expect(player.loans).toHaveLength(0);
    expect(player.debt).toBe(0);
  });

  it('does not declare bankruptcy before day 120 of continuous negative cash', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.cash = -1_000_000_000_000;
    player.cashNegativeDays = 118;
    player.products = [];
    player.employees = [];
    player.facilities = [];
    player.loans = [];
    player.debt = 0;

    const engine = new GameEngine(world);
    engine.stepDays(1);
    expect(player.cashNegativeDays).toBe(119);
    expect(player.bankrupt).toBe(false);

    engine.stepDays(1);
    expect(player.cashNegativeDays).toBe(120);
    expect(player.bankrupt).toBe(true);
    expect(player.creditRating).toBe('D');
  });

  it('resets the continuous negative-cash counter when cash recovers', () => {
    const world = makeWorld();
    const player = playerOf(world);
    // Keep enough positive liquidity to cover the day's operating costs.
    player.cash = 1_000_000_000_000;
    player.cashNegativeDays = 119;
    player.products = [];
    player.employees = [];
    player.facilities = [];

    const engine = new GameEngine(world);
    engine.stepDays(1);

    expect(player.cashNegativeDays).toBe(0);
    expect(player.bankrupt).toBe(false);
  });

  it('never lends to an already bankrupt company', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.bankrupt = true;

    expect(takeLoanFor(player, 100_000_000, world).ok).toBe(false);
    expect(player.loans).toHaveLength(0);
  });

  it('blocks further borrowing once the exact limit is fully used', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.creditRating = creditRatingOf(player, world);
    const limit = borrowingLimit(player, world);
    expect(takeLoanFor(player, limit, world).ok).toBe(true);
    expect(borrowingLimit(player, world)).toBeLessThan(100_000_000);
    expect(takeLoanFor(player, 100_000_000, world).ok).toBe(false);
  });

  it('keeps a loan unchanged when cash is one won short of the repayment', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.loans = [{
      id: 'short-cash-loan',
      principal: 1_000_000_000,
      balance: 1_000_000_000,
      rateAnnual: 0.06,
      takenDay: 0,
      termMonths: 36,
    }];
    player.debt = 1_000_000_000;
    player.cash = 999_999_999;

    const result = repayLoanFor(player, 'short-cash-loan', 1_000_000_000, world);
    expect(result.ok).toBe(false);
    expect(player.cash).toBe(999_999_999);
    expect(player.debt).toBe(1_000_000_000);
    expect(player.loans[0]?.balance).toBe(1_000_000_000);
  });

  it('reduces a loan on partial repayment and clears a sub-million remainder', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.loans = [{
      id: 'partial-loan',
      principal: 2_000_000_000,
      balance: 2_000_000_000,
      rateAnnual: 0.06,
      takenDay: 0,
      termMonths: 36,
    }];
    player.debt = 2_000_000_000;
    player.cash = 10_000_000_000;

    expect(repayLoanFor(player, 'partial-loan', 500_000_000, world).ok).toBe(true);
    expect(player.loans[0]?.balance).toBe(1_500_000_000);
    expect(player.debt).toBe(1_500_000_000);

    player.loans[0].balance = 1_000_500_000;
    player.debt = 1_000_500_000;
    const cashBefore = player.cash;
    expect(repayLoanFor(player, 'partial-loan', 1_000_000_000, world).ok).toBe(true);
    expect(player.loans).toHaveLength(0);
    expect(player.debt).toBe(0);
    expect(player.cash).toBe(cashBefore - 1_000_000_000);
  });

  it('requires insolvency as well as 120 negative-cash days for bankruptcy', () => {
    const world = makeWorld();
    const player = playerOf(world);
    player.products = [];
    player.employees = [];
    player.loans = [];
    player.debt = 0;
    player.cash = -1;
    player.cashNegativeDays = 119;

    const engine = new GameEngine(world);
    engine.stepDays(2);

    expect(player.cash).toBeLessThan(0);
    expect(player.cashNegativeDays).toBe(121);
    expect(player.bankrupt).toBe(false);
  });
});

describe('acquisition boundaries', () => {
  it('rejects an acquisition one won short of price plus inherited overdraft, then accepts the exact amount', () => {
    const world = makeWorld();
    const acquirer = playerOf(world);
    const target = world.companies.find((company) => !company.isPlayer && !company.bankrupt);
    if (!target) throw new Error('target missing');
    target.cash = -5_000_000_000;
    const price = acquisitionPrice(target, world);
    const overdraft = 5_000_000_000;
    const required = price + overdraft;
    acquirer.loans = [];
    acquirer.debt = 0;
    acquirer.cash = required - 1;

    expect(canAcquire(acquirer, target, world).ok).toBe(false);
    expect(acquireCompany(acquirer, target, world).ok).toBe(false);
    expect(target.bankrupt).toBe(false);
    expect(acquirer.cash).toBe(required - 1);

    acquirer.cash = required;
    const result = acquireCompany(acquirer, target, world);
    expect(result.ok).toBe(true);
    expect(target.bankrupt).toBe(true);
    expect(target.bankruptDay).toBe(world.clock.day);
    expect(acquirer.cash).toBeCloseTo(0, 0);
  });

  it('assumes target debt and rejects bankrupt, self and player targets', () => {
    const world = makeWorld();
    const acquirer = playerOf(world);
    const target = world.companies.find((company) => !company.isPlayer && !company.bankrupt);
    if (!target) throw new Error('target missing');
    target.loans = [];
    target.debt = 10_000_000_000;
    const beforeDebt = acquirer.debt;
    acquirer.cash = 1_000_000_000_000_000;

    expect(acquireCompany(acquirer, target, world).ok).toBe(true);
    expect(acquirer.debt - beforeDebt).toBeCloseTo(10_000_000_000, 0);
    expect(acquirer.loans.some((loan) => loan.balance === 10_000_000_000)).toBe(true);
    expect(target.debt).toBe(0);

    const rival = world.companies.find((company) => !company.isPlayer && !company.bankrupt && company.ai);
    if (!rival) throw new Error('rival missing');
    expect(canAcquire(rival, rival, world).ok).toBe(false);
    expect(canAcquire(rival, acquirer, world).ok).toBe(false);

    const bankruptTarget = world.companies.find((company) => !company.isPlayer && !company.bankrupt && company.id !== rival.id);
    if (!bankruptTarget) throw new Error('second target missing');
    bankruptTarget.bankrupt = true;
    expect(canAcquire(acquirer, bankruptTarget, world).ok).toBe(false);

    rival.bankrupt = true;
    const healthyTarget = world.companies.find((company) => !company.isPlayer && !company.bankrupt);
    if (!healthyTarget) throw new Error('healthy target missing');
    expect(canAcquire(rival, healthyTarget, world).ok).toBe(false);
  });
});
