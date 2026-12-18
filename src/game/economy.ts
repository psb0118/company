import type { CyclePhase, EconomyState, IndustryId, WorldState } from '../types/game';
import { DAYS_PER_MONTH, HISTORY_MONTHS, INDUSTRY_IDS } from './constants';
import { INDUSTRIES } from './data/industries';
import { addNews } from './news';
import { clamp, formatNumber, monthLabel, rand, randRange } from './rng';

const CYCLE_ORDER: CyclePhase[] = ['expansion', 'peak', 'recession', 'trough'];
const GDP_RESPONSE = 0.018;
const CONFIDENCE_RESPONSE = 0.018;
const UNEMPLOYMENT_RESPONSE = 0.01;
const INFLATION_RESPONSE = 0.015;
const INTEREST_RESPONSE = 0.02;

function cycleTargets(phase: CyclePhase): { growth: number; confidence: number } {
  switch (phase) {
    case 'expansion':
      return { growth: 3.4, confidence: 62 };
    case 'peak':
      return { growth: 4.6, confidence: 72 };
    case 'recession':
      return { growth: -1.4, confidence: 40 };
    case 'trough':
      return { growth: -0.6, confidence: 32 };
  }
}

export function initializeEconomy(world: WorldState): EconomyState {
  const phase: CyclePhase = 'expansion';
  return {
    gdpGrowth: 2.8,
    interestRate: 3.25,
    inflation: 2.4,
    unemployment: 3.6,
    consumerConfidence: 58,
    commodityIndex: 1.0,
    exchangeRate: 1320,
    cycle: phase,
    cycleMonthsLeft: 9,
    priceLevel: 1,
    history: [],
  };
}

export function updateEconomyDaily(world: WorldState): void {
  const economy = world.economy;
  const targets = cycleTargets(economy.cycle);
  const noise = (rand(world) - 0.5) * 0.02;

  economy.gdpGrowth += (targets.growth - economy.gdpGrowth) * GDP_RESPONSE + noise;
  const confidenceTarget = targets.confidence + economy.gdpGrowth * 1.2 - Math.max(0, economy.inflation - 3) * 2.2;
  economy.consumerConfidence += (clamp(confidenceTarget, 15, 90) - economy.consumerConfidence) * CONFIDENCE_RESPONSE;
  const unemploymentTarget = 6.2 - economy.gdpGrowth * 0.55 + (economy.cycle === 'recession' ? 0.6 : 0);
  economy.unemployment += (clamp(unemploymentTarget, 2, 12) - economy.unemployment) * UNEMPLOYMENT_RESPONSE;
  const inflationTarget = 1.2 + economy.gdpGrowth * 0.42 + (economy.commodityIndex - 1) * 2.6;
  economy.inflation += (clamp(inflationTarget, -1.5, 12) - economy.inflation) * INFLATION_RESPONSE;
  const taylorTarget = 1.6 + economy.inflation * 1.25 + Math.max(0, economy.gdpGrowth - 2.5) * 0.5;
  economy.interestRate += (clamp(taylorTarget, 0.4, 14) - economy.interestRate) * INTEREST_RESPONSE;
  economy.commodityIndex += ((1 + economy.inflation * 0.004 + economy.gdpGrowth * 0.0007) - economy.commodityIndex) * 0.01 + noise * 0.35;
  economy.commodityIndex = clamp(economy.commodityIndex, 0.65, 2.2);
  const exchangeTarget = 1250 + economy.interestRate * 22 - economy.gdpGrowth * 8;
  economy.exchangeRate += (exchangeTarget - economy.exchangeRate) * 0.004 + (rand(world) - 0.5) * 0.6;
  economy.exchangeRate = clamp(economy.exchangeRate, 900, 1900);
}

/** Nominal industry growth: real GDP adjusted by beta plus inflation. */
export function industryGrowthRate(gdpGrowth: number, inflation: number, growthBeta: number): number {
  return ((1 + gdpGrowth / 100) * (1 + inflation / 100) - 1) * growthBeta;
}

/** Current nominal reference price after cumulative inflation. */
export function currentReferencePrice(world: WorldState, industry: IndustryId): number {
  return INDUSTRIES[industry].referencePrice * Math.max(0.01, world.economy.priceLevel ?? 1);
}

export function updateEconomyMonthly(world: WorldState): void {
  const economy = world.economy;
  economy.cycleMonthsLeft -= 1;
  if (economy.cycleMonthsLeft <= 0) {
    const index = CYCLE_ORDER.indexOf(economy.cycle);
    const next = CYCLE_ORDER[(index + 1) % CYCLE_ORDER.length];
    economy.cycle = next;
    economy.cycleMonthsLeft = Math.round(randRange(world, 6, 15));
    const labels: Record<CyclePhase, string> = {
      expansion: '경기 확장 국면에 진입했습니다.',
      peak: '경기가 정점에 도달했습니다.',
      recession: '경기 침체 국면에 진입했습니다.',
      trough: '경기가 바닥을 다지고 있습니다.',
    };
    addNews(world, 'economy', `세계 경제: ${labels[next]}`, `기준금리 ${economy.interestRate.toFixed(2)}%, 물가 상승률 ${economy.inflation.toFixed(1)}%.`, 3);
  }

  const monthlyPriceFactor = Math.pow(Math.max(0.01, 1 + economy.inflation / 100), 1 / 12);
  economy.priceLevel = Math.max(0.01, (economy.priceLevel ?? 1) * monthlyPriceFactor);
  for (const company of world.companies) {
    if (company.bankrupt) continue;
    for (const product of company.products) {
      if (product.status === 'active') product.price = Math.max(1, product.price * monthlyPriceFactor);
    }
  }

  for (const industryId of INDUSTRY_IDS) {
    const def = INDUSTRIES[industryId];
    const state = world.industries[industryId];
    const noise = randRange(world, -0.012, 0.012);
    // GDP and inflation are percentage points; industry growth is a decimal fraction.
    const growth = clamp(
      industryGrowthRate(economy.gdpGrowth, economy.inflation, def.growthBeta) + noise + randRange(world, -0.004, 0.004),
      -0.12,
      0.16,
    );
    state.growthRate = growth;
    // Market size compounds daily in GameEngine; monthly close only refreshes the growth rate.
    state.demandIndex = clamp(0.7 + economy.consumerConfidence / 140, 0.5, 1.4);
    state.avgPrice = currentReferencePrice(world, industryId) * clamp(1 + randRange(world, -0.015, 0.015), 0.9, 1.1);
  }

  const snapshot = {
    month: Math.floor(world.clock.day / DAYS_PER_MONTH),
    label: monthLabel(world.clock.day),
    gdpGrowth: economy.gdpGrowth,
    interestRate: economy.interestRate,
    inflation: economy.inflation,
    unemployment: economy.unemployment,
    consumerConfidence: economy.consumerConfidence,
    commodityIndex: economy.commodityIndex,
    exchangeRate: economy.exchangeRate,
    cycle: economy.cycle,
  };
  economy.history.push(snapshot);
  if (economy.history.length > HISTORY_MONTHS) economy.history.splice(0, economy.history.length - HISTORY_MONTHS);

  if (world.clock.day % 360 === 0) {
    addNews(
      world,
      'economy',
      `${monthLabel(world.clock.day)} 세계 경제 연간 결산`,
      `GDP 성장률 ${economy.gdpGrowth.toFixed(1)}%, 물가 상승률 ${economy.inflation.toFixed(1)}%, 실업률 ${economy.unemployment.toFixed(1)}%, 환율 ${formatNumber(economy.exchangeRate)}원.`,
      3,
    );
  }
}

export function industryGrowthSummary(world: WorldState): Array<{ id: IndustryId; growth: number; marketSize: number }> {
  return INDUSTRY_IDS.map((id) => ({
    id,
    growth: world.industries[id].growthRate,
    marketSize: world.industries[id].marketSize,
  })).sort((a, b) => b.growth - a.growth);
}

export function economicOutlook(world: WorldState): { score: number; summary: string } {
  const economy = world.economy;
  const score = clamp(
    economy.gdpGrowth * 8 + (economy.consumerConfidence - 50) * 0.5 - Math.max(0, economy.inflation - 3) * 4 - Math.max(0, economy.interestRate - 5) * 3,
    -60,
    80,
  );
  let summary = '중립적인 경기 흐름입니다.';
  if (score > 35) summary = '강한 성장세입니다. 공격적인 투자를 고려할 시점입니다.';
  else if (score > 10) summary = '완만한 성장 국면입니다. 안정적인 확장이 유리합니다.';
  else if (score < -30) summary = '심각한 침체입니다. 현금 확보와 비용 절감이 우선입니다.';
  else if (score < 0) summary = '둔화 국면입니다. 신규 투자에 신중해야 합니다.';
  return { score, summary };
}

export function industryDemandFactorForWorld(world: WorldState, industry: IndustryId): number {
  return clamp(world.industries[industry].demandIndex * (1 + world.industries[industry].growthRate * 0.5), 0.5, 1.5);
}
