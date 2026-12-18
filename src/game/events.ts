import type { ActiveEffect, IndustryId, WorldState } from '../types/game';
import { INDUSTRIES } from './data/industries';
import { addCash } from './finance';
import { addNews } from './news';
import { chance, clamp, makeId, pick, rand, randRange } from './rng';
import { activeProducts } from './market';

interface EventDefinition {
  id: string;
  title: string;
  body: (world: WorldState) => string;
  weight: number;
  importance: 1 | 2 | 3;
  condition?: (world: WorldState) => boolean;
  apply: (world: WorldState) => void;
}

function addEffect(world: WorldState, effect: Omit<ActiveEffect, 'id'>): void {
  world.effects.push({ ...effect, id: makeId('fx') });
  if (world.effects.length > 12) world.effects.shift();
}

const playerCompany = (world: WorldState) => world.companies.find((company) => company.isPlayer);

const ECONOMY_EVENTS: EventDefinition[] = [
  {
    id: 'rate-hike',
    title: '중앙은행 기준금리 인상',
    body: () => '물가 압력이 커지며 기준금리가 인상되었습니다. 차입 비용이 증가합니다.',
    weight: 10,
    importance: 3,
    condition: (world) => world.economy.inflation > 2.5,
    apply: (world) => {
      world.economy.interestRate = clamp(world.economy.interestRate + 0.5, 0.4, 14);
      addEffect(world, {
        label: '긴축 사이클',
        daysLeft: 240,
        demandMultiplier: 0.97,
        costMultiplier: 1,
        productionMultiplier: 1,
        interestDelta: 0.003,
      });
    },
  },
  {
    id: 'rate-cut',
    title: '중앙은행 기준금리 인하',
    body: () => '경기 부양을 위해 기준금리가 인하되었습니다. 자금 조달 여건이 개선됩니다.',
    weight: 10,
    importance: 3,
    condition: (world) => world.economy.gdpGrowth < 2,
    apply: (world) => {
      world.economy.interestRate = clamp(world.economy.interestRate - 0.45, 0.4, 14);
      addEffect(world, {
        label: '완화적 통화정책',
        daysLeft: 240,
        demandMultiplier: 1.04,
        costMultiplier: 1,
        productionMultiplier: 1,
        interestDelta: -0.002,
      });
    },
  },
  {
    id: 'commodity-spike',
    title: '원자재 가격 급등',
    body: () => '공급망 병목으로 원자재 가격이 급등했습니다. 생산 원가가 상승합니다.',
    weight: 12,
    importance: 2,
    apply: (world) => {
      world.economy.commodityIndex = clamp(world.economy.commodityIndex + 0.14, 0.6, 2.4);
      addEffect(world, {
        label: '원자재 급등',
        daysLeft: 150,
        demandMultiplier: 0.98,
        costMultiplier: 1.1,
        productionMultiplier: 1,
        interestDelta: 0,
      });
    },
  },
  {
    id: 'commodity-relief',
    title: '원자재 가격 안정',
    body: () => '공급망이 정상화되며 원자재 가격이 하락했습니다.',
    weight: 8,
    importance: 2,
    apply: (world) => {
      world.economy.commodityIndex = clamp(world.economy.commodityIndex - 0.08, 0.6, 2.4);
      addEffect(world, {
        label: '공급망 안정',
        daysLeft: 180,
        demandMultiplier: 1.02,
        costMultiplier: 0.95,
        productionMultiplier: 1,
        interestDelta: 0,
      });
    },
  },
  {
    id: 'consumer-boom',
    title: '소비 심리 급반등',
    body: () => '고용 개선과 임금 상승으로 소비 심리가 크게 살아났습니다.',
    weight: 10,
    importance: 2,
    apply: (world) => {
      world.economy.consumerConfidence = clamp(world.economy.consumerConfidence + 10, 10, 95);
      addEffect(world, {
        label: '소비 붐',
        daysLeft: 180,
        demandMultiplier: 1.1,
        costMultiplier: 1.02,
        productionMultiplier: 1,
        interestDelta: 0,
      });
    },
  },
  {
    id: 'consumer-slump',
    title: '가계 부채 증가로 소비 위축',
    body: () => '가계 부채 부담이 커지며 소비 지출이 줄었습니다.',
    weight: 9,
    importance: 2,
    condition: (world) => world.economy.interestRate > 4,
    apply: (world) => {
      world.economy.consumerConfidence = clamp(world.economy.consumerConfidence - 9, 10, 95);
      addEffect(world, {
        label: '소비 위축',
        daysLeft: 150,
        demandMultiplier: 0.92,
        costMultiplier: 1,
        productionMultiplier: 1,
        interestDelta: 0,
      });
    },
  },
  {
    id: 'tech-regulation',
    title: '신기술 규제 강화',
    body: () => '정부가 첨단 기술에 대한 규제를 강화했습니다. 관련 산업의 비용이 증가합니다.',
    weight: 6,
    importance: 2,
    apply: (world) => {
      const candidates: IndustryId[] = ['it', 'bio', 'media'];
      const industry = pick(world, candidates);
      addEffect(world, {
        label: `${INDUSTRIES[industry].name} 규제 강화`,
        daysLeft: 210,
        demandMultiplier: 0.95,
        costMultiplier: 1.06,
        productionMultiplier: 1,
        interestDelta: 0,
        industry,
      });
    },
  },
  {
    id: 'export-boom',
    title: '수출 호조',
    body: () => '주요 수출 시장이 회복되며 제조업 수주가 증가했습니다.',
    weight: 9,
    importance: 2,
    apply: (world) => {
      addEffect(world, {
        label: '수출 호조',
        daysLeft: 180,
        demandMultiplier: 1.06,
        costMultiplier: 0.99,
        productionMultiplier: 1,
        interestDelta: 0,
      });
    },
  },
  {
    id: 'fx-shock',
    title: '환율 급변동',
    body: () => '외환 시장이 출렁이며 수입 부품 비용이 상승했습니다.',
    weight: 7,
    importance: 2,
    apply: (world) => {
      world.economy.exchangeRate = clamp(world.economy.exchangeRate * randRange(world, 1.05, 1.12), 900, 1900);
      addEffect(world, {
        label: '환율 불안',
        daysLeft: 120,
        demandMultiplier: 0.99,
        costMultiplier: 1.05,
        productionMultiplier: 1,
        interestDelta: 0,
      });
    },
  },
];

const COMPANY_EVENTS: EventDefinition[] = [
  {
    id: 'grant',
    title: '정부 R&D 지원사업 선정',
    body: () => '정부 지원사업에 선정되어 연구개발 보조금을 받았습니다.',
    weight: 6,
    importance: 2,
    apply: (world) => {
      const company = playerCompany(world);
      if (!company) return;
      const amount = 2_000_000_000;
      addCash(company, amount, 'grant', '정부 R&D 보조금', world.clock.day);
      company.tech = clamp(company.tech + 0.8, 0, 100);
      addNews(world, 'finance', `${company.name}, 정부 R&D 보조금 ${(amount / 1e8).toFixed(0)}억원 확보`, '연구개발 재원이 확충되었습니다.', 2);
    },
  },
  {
    id: 'strike',
    title: '노조 부분 파업',
    body: () => '임금 협상 결렬로 생산직이 부분 파업에 들어갔습니다.',
    weight: 5,
    importance: 3,
    condition: (world) => {
      const company = playerCompany(world);
      return !!company && company.employees.some((employee) => employee.satisfaction < 45);
    },
    apply: (world) => {
      const company = playerCompany(world);
      if (!company) return;
      addEffect(world, {
        label: '부분 파업',
        daysLeft: 30,
        demandMultiplier: 1,
        costMultiplier: 1,
        productionMultiplier: 0.72,
        interestDelta: 0,
        companyId: company.id,
      });
      addNews(world, 'event', '부분 파업 발생', '생산 능력이 30일간 28% 감소합니다.', 3);
    },
  },
  {
    id: 'scandal',
    title: '품질 논란 확산',
    body: () => '제품 결함 논란이 확산되어 브랜드 신뢰가 훼손되었습니다.',
    weight: 4,
    importance: 3,
    condition: (world) => {
      const company = playerCompany(world);
      return !!company && company.brand > 25;
    },
    apply: (world) => {
      const company = playerCompany(world);
      if (!company) return;
      company.brand = clamp(company.brand - 4, 2, 99);
      company.reputation = clamp(company.reputation - 8, 0, 100);
      for (const product of activeProducts(company)) product.quality = clamp(product.quality - 2, 5, 99);
      addNews(world, 'event', `${company.name}, 품질 논란`, '브랜드 가치와 평판이 하락했습니다. 품질 개선이 필요합니다.', 3);
    },
  },
  {
    id: 'big-order',
    title: '대형 공급 계약 체결',
    body: () => '대형 고객사와 장기 공급 계약을 체결했습니다.',
    weight: 6,
    importance: 2,
    condition: (world) => {
      const company = playerCompany(world);
      return !!company && company.products.some((product) => product.quality >= 55);
    },
    apply: (world) => {
      const company = playerCompany(world);
      if (!company) return;
      const amount = 1_500_000_000;
      addCash(company, amount, 'revenue', '대형 공급 계약 선수금', world.clock.day);
      company.reputation = clamp(company.reputation + 4, 0, 100);
      addNews(world, 'company', `${company.name}, 대형 공급 계약 수주`, `계약 규모 ${(amount / 1e8).toFixed(0)}억원. 평판이 상승했습니다.`, 2);
    },
  },
  {
    id: 'talent-leak',
    title: '핵심 인재 이탈',
    body: () => '경쟁사 스카우트로 핵심 연구 인력이 이탈했습니다.',
    weight: 5,
    importance: 2,
    condition: (world) => {
      const company = playerCompany(world);
      return !!company && company.tech > 25;
    },
    apply: (world) => {
      const company = playerCompany(world);
      if (!company) return;
      company.tech = clamp(company.tech - 1.6, 0, 100);
      const rndStaff = company.employees.filter((employee) => employee.department === 'rnd');
      if (rndStaff.length > 0) {
        const target = rndStaff[Math.floor(rand(world) * rndStaff.length)];
        company.employees = company.employees.filter((employee) => employee.id !== target.id);
      }
      addNews(world, 'company', `${company.name}, 핵심 인재 이탈`, '연구개발 인력이 경쟁사로 이동했습니다. 처우 개선이 필요합니다.', 2);
    },
  },
];

const ALL_EVENTS = [...ECONOMY_EVENTS, ...COMPANY_EVENTS];

function weightedEvent(world: WorldState, pool: EventDefinition[]): EventDefinition {
  const available = pool.filter((event) => !event.condition || event.condition(world));
  const total = available.reduce((sum, event) => sum + event.weight, 0);
  let roll = rand(world) * total;
  for (const event of available) {
    roll -= event.weight;
    if (roll <= 0) return event;
  }
  return available[available.length - 1] ?? ECONOMY_EVENTS[0];
}

export function maybeRunDailyEvent(world: WorldState): void {
  if (!chance(world, 0.0028)) return;
  const event = weightedEvent(world, ALL_EVENTS);
  event.apply(world);
  addNews(world, 'event', event.title, event.body(world), event.importance);
}

export function maybeRunMonthlyEvent(world: WorldState): void {
  if (!chance(world, 0.32)) return;
  const event = weightedEvent(world, ECONOMY_EVENTS);
  event.apply(world);
  addNews(world, 'event', event.title, event.body(world), event.importance);
}

export function decayEffects(world: WorldState): void {
  for (const effect of world.effects) effect.daysLeft -= 1;
  world.effects = world.effects.filter((effect) => effect.daysLeft > 0);
}

export function effectCostMultiplier(world: WorldState, companyId: string): number {
  return world.effects
    .filter((effect) => !effect.companyId || effect.companyId === companyId)
    .reduce((total, effect) => total * effect.costMultiplier, 1);
}

export function effectDemandMultiplier(world: WorldState, companyId: string): number {
  return world.effects
    .filter((effect) => !effect.companyId || effect.companyId === companyId)
    .reduce((total, effect) => total * effect.demandMultiplier, 1);
}
