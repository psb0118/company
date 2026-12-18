import { describe, expect, it, vi } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { GameEngine } from '../src/game/engine';
import { INDUSTRY_IDS } from '../src/game/constants';
import { companyRelativeShare, industryMarketConcentration } from '../src/game/market';
import { valuationOf } from '../src/game/finance';
import type { Difficulty, FoundingConfig, IndustryId } from '../src/types/game';

const BASE_CONFIG: FoundingConfig = {
  companyName: 'AI 균형 측정',
  ceoName: '측정',
  logoGlyph: 'M',
  color: '#38bdf8',
  hqCity: '서울',
  industry: 'it',
  initialCapital: 100_000_000_000,
  description: 'AI 성장 균형 측정',
  strategy: 'growth',
  difficulty: 'normal',
};

const MEASUREMENT_SEEDS = [0.11, 0.19, 0.29, 0.37, 0.41, 0.53, 0.61, 0.73, 0.83, 0.97];
const TARGET_INDUSTRIES: IndustryId[] = ['manufacturing', 'construction', 'media', 'logistics'];
const SIMULATION_YEARS = 10;
const INITIAL_AI_COUNT = 7;

interface RunSummary {
  difficulty: Difficulty;
  initialAI: number;
  entrants: number;
  activeAI: number;
  bankruptAI: number;
  survivalRate: number;
  initialSurvivalRate: number;
  entrantSurvivalRate: number | null;
  targetEntrants: number;
  targetActive: number;
  topValuationShare: number;
  peakMonthlyTopValuationShare: number;
  top3ValuationShare: number;
  valuationHhi: number;
  maxDominantMarkets: number;
  maxConcentration: number;
  activeByIndustry: Record<IndustryId, number>;
}

function makeWorld(difficulty: Difficulty, randomValue: number) {
  vi.spyOn(Math, 'random').mockReturnValue(randomValue);
  vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000 + Math.floor(randomValue * 10_000));
  const world = createNewGame({ ...BASE_CONFIG, difficulty });
  vi.restoreAllMocks();
  const player = world.companies.find((company) => company.isPlayer);
  if (!player) throw new Error('Player company missing');
  // The player stays solvent but does not trade, so only autonomous competitors affect the result.
  player.cash = 1e30;
  player.debt = 0;
  player.loans = [];
  player.products = [];
  player.marketingBudgetMonthly = 0;
  world.rngState = (0x9e3779b9 ^ Math.floor(randomValue * 0xffffffff)) >>> 0;
  return world;
}

function summarize(
  world: ReturnType<typeof createNewGame>,
  difficulty: Difficulty,
  peakMonthlyTopValuationShare: number,
  maxDominantMarkets: number,
): RunSummary {
  const ai = world.companies.filter((company) => !company.isPlayer);
  const initialAI = ai.filter((company) => company.foundedDay < 0);
  const entrants = ai.filter((company) => company.foundedDay >= 0);
  const active = ai.filter((company) => !company.bankrupt);
  const bankrupt = ai.filter((company) => company.bankrupt);
  const bankruptInitial = bankrupt.filter((company) => company.foundedDay < 0);
  const bankruptEntrants = bankrupt.filter((company) => company.foundedDay >= 0);
  const valuations = active.map((company) => Math.max(0, valuationOf(company, world)));
  const sortedValuations = valuations.slice().sort((a, b) => b - a);
  const totalValuation = valuations.reduce((total, value) => total + value, 0);
  const activeByIndustry = Object.fromEntries(
    INDUSTRY_IDS.map((industry) => [
      industry,
      active.filter((company) => company.industry === industry).length,
    ]),
  ) as Record<IndustryId, number>;
  return {
    difficulty,
    initialAI: initialAI.length,
    entrants: entrants.length,
    activeAI: active.length,
    bankruptAI: bankrupt.length,
    survivalRate: ai.length > 0 ? active.length / ai.length : 0,
    initialSurvivalRate: initialAI.length > 0 ? (initialAI.length - bankruptInitial.length) / initialAI.length : 0,
    entrantSurvivalRate:
      entrants.length > 0 ? (entrants.length - bankruptEntrants.length) / entrants.length : null,
    targetEntrants: entrants.filter((company) => TARGET_INDUSTRIES.includes(company.industry)).length,
    targetActive: active.filter((company) => TARGET_INDUSTRIES.includes(company.industry)).length,
    topValuationShare: totalValuation > 0 ? (sortedValuations[0] ?? 0) / totalValuation : 0,
    peakMonthlyTopValuationShare,
    top3ValuationShare:
      totalValuation > 0
        ? sortedValuations.slice(0, 3).reduce((total, value) => total + value, 0) / totalValuation
        : 0,
    valuationHhi:
      totalValuation > 0
        ? valuations.reduce((total, value) => total + (value / totalValuation) ** 2, 0)
        : 0,
    maxDominantMarkets,
    maxConcentration: Math.max(...INDUSTRY_IDS.map((industry) => industryMarketConcentration(world, industry))),
    activeByIndustry,
  };
}

describe('autonomous competitor balance', () => {
  it('keeps ten-year AI survival and bankruptcy rates within a balanced range', () => {
    const summaries: RunSummary[] = [];

    for (const difficulty of ['easy', 'normal', 'hard'] as Difficulty[]) {
      for (const randomValue of MEASUREMENT_SEEDS) {
        const world = makeWorld(difficulty, randomValue);
        const engine = new GameEngine(world);
        let peakMonthlyTopValuationShare = 0;
        let maxDominantMarkets = 0;
        for (let day = 1; day <= 360 * SIMULATION_YEARS; day += 1) {
          engine.stepDay();
          if (day % 30 !== 0) continue;
          const active = world.companies.filter((company) => !company.isPlayer && !company.bankrupt);
          const valuations = active.map((company) => Math.max(0, valuationOf(company, world)));
          const totalValuation = valuations.reduce((total, value) => total + value, 0);
          if (totalValuation > 0) {
            peakMonthlyTopValuationShare = Math.max(
              peakMonthlyTopValuationShare,
              Math.max(...valuations) / totalValuation,
            );
          }
          for (const company of active) {
            const dominantMarkets = INDUSTRY_IDS.filter(
              (industry) => companyRelativeShare(world, company, industry) >= 0.5,
            ).length;
            maxDominantMarkets = Math.max(maxDominantMarkets, dominantMarkets);
          }
        }
        expect(world.clock.day).toBe(360 * SIMULATION_YEARS);
        summaries.push(summarize(world, difficulty, peakMonthlyTopValuationShare, maxDominantMarkets));
      }
    }

    const average = (difficulty: Difficulty, pick: (summary: RunSummary) => number) => {
      const runs = summaries.filter((summary) => summary.difficulty === difficulty);
      return runs.reduce((total, summary) => total + pick(summary), 0) / runs.length;
    };
    const survivalRanges: Record<Difficulty, [number, number]> = {
      easy: [0.55, 0.85],
      normal: [0.5, 0.8],
      hard: [0.4, 0.75],
    };

    for (const summary of summaries) {
      expect(summary.initialAI).toBe(INITIAL_AI_COUNT);
      expect(summary.entrants).toBeGreaterThan(0);
      expect(summary.activeAI).toBeGreaterThanOrEqual(3);
      expect(summary.activeAI + summary.bankruptAI).toBe(summary.initialAI + summary.entrants);
      expect(summary.initialSurvivalRate).toBeGreaterThanOrEqual(0.6);
      expect(summary.survivalRate).toBeGreaterThanOrEqual(0.3);
      expect(summary.survivalRate).toBeLessThanOrEqual(0.95);
      expect(summary.topValuationShare).toBeLessThanOrEqual(0.5);
      expect(summary.peakMonthlyTopValuationShare).toBeLessThanOrEqual(0.5);
      expect(summary.valuationHhi).toBeLessThanOrEqual(0.25);
      expect(summary.maxDominantMarkets).toBeLessThanOrEqual(3);
      expect(summary.maxConcentration).toBeLessThanOrEqual(1);
      if (summary.entrantSurvivalRate !== null) {
        expect(summary.entrantSurvivalRate).toBeGreaterThanOrEqual(0);
        expect(summary.entrantSurvivalRate).toBeLessThanOrEqual(1);
      }
    }

    for (const difficulty of ['easy', 'normal', 'hard'] as Difficulty[]) {
      const survival = average(difficulty, (summary) => summary.survivalRate);
      expect(survival).toBeGreaterThanOrEqual(survivalRanges[difficulty][0]);
      expect(survival).toBeLessThanOrEqual(survivalRanges[difficulty][1]);
      expect(average(difficulty, (summary) => summary.targetEntrants)).toBeGreaterThanOrEqual(4);
      expect(average(difficulty, (summary) => summary.targetActive)).toBeGreaterThanOrEqual(1);
    }

    const easySurvival = average('easy', (summary) => summary.survivalRate);
    const normalSurvival = average('normal', (summary) => summary.survivalRate);
    const hardSurvival = average('hard', (summary) => summary.survivalRate);
    expect(easySurvival).toBeGreaterThan(normalSurvival);
    expect(normalSurvival).toBeGreaterThan(hardSurvival);
    expect(average('easy', (summary) => summary.topValuationShare)).toBeLessThanOrEqual(0.5);
    expect(average('hard', (summary) => summary.topValuationShare)).toBeLessThanOrEqual(0.4);
    expect(average('hard', (summary) => summary.top3ValuationShare)).toBeLessThanOrEqual(0.7);
    expect(average('hard', (summary) => summary.valuationHhi)).toBeLessThanOrEqual(0.22);
    expect(average('hard', (summary) => summary.activeAI)).toBeGreaterThanOrEqual(3);
  }, 240_000);
});
