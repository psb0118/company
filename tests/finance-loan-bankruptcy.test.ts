import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { GameEngine } from '../src/game/engine';
import {
  borrowingLimit,
  creditRatingOf,
  repayLoanFor,
  takeLoanFor,
} from '../src/game/finance';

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
});
