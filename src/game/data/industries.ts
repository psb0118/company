import type { IndustryId } from '../../types/game';

export interface IndustryDef {
  id: IndustryId;
  name: string;
  icon: string;
  color: string;
  marketSize: number;
  referencePrice: number;
  unitCostRatio: number;
  competition: number;
  growthBeta: number;
  priceElasticity: number;
  startQuality: number;
  startBrand: number;
  salaryScale: number;
  entryBarrier: 'low' | 'medium' | 'high';
  profitability: 'low' | 'medium' | 'high';
  description: string;
  aIPriceTarget: number;
}

/**
 * Market sizes are in KRW. They are intentionally large (national economy scale)
 * while an individual company starts small.
 */
export const INDUSTRIES: Record<IndustryId, IndustryDef> = {
  it: {
    id: 'it',
    name: 'IT 및 전자',
    icon: '💠',
    color: '#38bdf8',
    marketSize: 180_000_000_000_000,
    referencePrice: 1_200_000,
    unitCostRatio: 0.66,
    competition: 9_000,
    growthBeta: 1.25,
    priceElasticity: 1.7,
    startQuality: 52,
    startBrand: 14,
    salaryScale: 1.15,
    entryBarrier: 'medium',
    profitability: 'high',
    description: '스마트 기기와 소프트웨어. 빠른 기술 변화와 높은 성장 잠재력.',
    aIPriceTarget: 1.05,
  },
  auto: {
    id: 'auto',
    name: '자동차',
    icon: '🚗',
    color: '#f97316',
    marketSize: 220_000_000_000_000,
    referencePrice: 32_000_000,
    unitCostRatio: 0.78,
    competition: 16_000,
    growthBeta: 1.0,
    priceElasticity: 1.35,
    startQuality: 50,
    startBrand: 16,
    salaryScale: 1.05,
    entryBarrier: 'high',
    profitability: 'medium',
    description: '완성차와 부품. 거대한 설비 투자와 긴 공급망이 필요한 산업.',
    aIPriceTarget: 1.08,
  },
  finance: {
    id: 'finance',
    name: '금융',
    icon: '🏦',
    color: '#a78bfa',
    marketSize: 300_000_000_000_000,
    referencePrice: 900_000,
    unitCostRatio: 0.42,
    competition: 20_000,
    growthBeta: 0.85,
    priceElasticity: 1.15,
    startQuality: 48,
    startBrand: 12,
    salaryScale: 1.3,
    entryBarrier: 'high',
    profitability: 'high',
    description: '은행·보험·자산운용. 규제가 강하지만 자본 효율이 높다.',
    aIPriceTarget: 1.0,
  },
  bio: {
    id: 'bio',
    name: '바이오 및 제약',
    icon: '🧬',
    color: '#34d399',
    marketSize: 90_000_000_000_000,
    referencePrice: 180_000,
    unitCostRatio: 0.55,
    competition: 7_000,
    growthBeta: 1.3,
    priceElasticity: 1.2,
    startQuality: 46,
    startBrand: 10,
    salaryScale: 1.2,
    entryBarrier: 'high',
    profitability: 'high',
    description: '신약과 의료기기. 긴 개발 기간과 특허가 핵심 경쟁력.',
    aIPriceTarget: 1.12,
  },
  retail: {
    id: 'retail',
    name: '유통 및 소비재',
    icon: '🛒',
    color: '#facc15',
    marketSize: 150_000_000_000_000,
    referencePrice: 45_000,
    unitCostRatio: 0.62,
    competition: 26_000,
    growthBeta: 1.05,
    priceElasticity: 2.0,
    startQuality: 51,
    startBrand: 13,
    salaryScale: 0.85,
    entryBarrier: 'low',
    profitability: 'low',
    description: '소비재와 유통. 진입이 쉽지만 가격 경쟁이 치열하다.',
    aIPriceTarget: 0.95,
  },
  energy: {
    id: 'energy',
    name: '에너지',
    icon: '⚡',
    color: '#fb7185',
    marketSize: 400_000_000_000_000,
    referencePrice: 120_000,
    unitCostRatio: 0.72,
    competition: 22_000,
    growthBeta: 0.9,
    priceElasticity: 1.1,
    startQuality: 50,
    startBrand: 11,
    salaryScale: 1.1,
    entryBarrier: 'high',
    profitability: 'medium',
    description: '발전·정유·신재생. 원자재 가격과 정책에 크게 흔들린다.',
    aIPriceTarget: 1.0,
  },
  manufacturing: {
    id: 'manufacturing',
    name: '제조업',
    icon: '⚙️',
    color: '#94a3b8',
    marketSize: 250_000_000_000_000,
    referencePrice: 2_800_000,
    unitCostRatio: 0.74,
    competition: 12_000,
    growthBeta: 1.0,
    priceElasticity: 1.4,
    startQuality: 53,
    startBrand: 10,
    salaryScale: 0.95,
    entryBarrier: 'medium',
    profitability: 'medium',
    description: '산업재와 기계. 생산 효율과 납기 신뢰가 승부를 가른다.',
    aIPriceTarget: 1.02,
  },
  construction: {
    id: 'construction',
    name: '건설 및 부동산',
    icon: '🏗',
    color: '#d97706',
    marketSize: 180_000_000_000_000,
    referencePrice: 150_000_000,
    unitCostRatio: 0.8,
    competition: 15_000,
    growthBeta: 1.1,
    priceElasticity: 1.3,
    startQuality: 49,
    startBrand: 9,
    salaryScale: 0.9,
    entryBarrier: 'medium',
    profitability: 'medium',
    description: '주택·인프라 개발. 금리와 경기에 민감한 자본 집약 산업.',
    aIPriceTarget: 1.04,
  },
  media: {
    id: 'media',
    name: '미디어 및 엔터테인먼트',
    icon: '🎬',
    color: '#e879f9',
    marketSize: 120_000_000_000_000,
    referencePrice: 25_000,
    unitCostRatio: 0.5,
    competition: 8_000,
    growthBeta: 1.35,
    priceElasticity: 1.9,
    startQuality: 54,
    startBrand: 18,
    salaryScale: 1.0,
    entryBarrier: 'low',
    profitability: 'high',
    description: '콘텐츠·플랫폼. 히트 작품과 브랜드가 폭발적인 성장을 만든다.',
    aIPriceTarget: 0.98,
  },
  logistics: {
    id: 'logistics',
    name: '물류 및 운송',
    icon: '🚢',
    color: '#2dd4bf',
    marketSize: 140_000_000_000_000,
    referencePrice: 300_000,
    unitCostRatio: 0.7,
    competition: 11_000,
    growthBeta: 1.15,
    priceElasticity: 1.5,
    startQuality: 50,
    startBrand: 10,
    salaryScale: 0.9,
    entryBarrier: 'medium',
    profitability: 'medium',
    description: '물류망과 운송. 네트워크 규모가 원가를 결정한다.',
    aIPriceTarget: 1.0,
  },
};

export interface FacilityDef {
  type: 'hq' | 'factory' | 'lab' | 'logistics' | 'office' | 'branch';
  name: string;
  icon: string;
  description: string;
  baseCost: number;
  buildDays: number;
  upkeepMonthly: number;
  upgradeCostFactor: number;
  effect: string;
}

export const FACILITIES: Record<FacilityDef['type'], FacilityDef> = {
  hq: {
    type: 'hq',
    name: '본사',
    icon: '🏛',
    description: '경영의 중심. 관리 인력 수용력과 기본 생산 능력을 제공합니다.',
    baseCost: 2_000_000_000,
    buildDays: 60,
    upkeepMonthly: 40_000_000,
    upgradeCostFactor: 1.8,
    effect: '관리 인력 +30명, 기본 생산',
  },
  factory: {
    type: 'factory',
    name: '공장',
    icon: '🏭',
    description: '대량 생산 설비. 생산 능력을 크게 높입니다.',
    baseCost: 3_500_000_000,
    buildDays: 90,
    upkeepMonthly: 160_000_000,
    upgradeCostFactor: 1.7,
    effect: '생산 능력 +8,000만원/일',
  },
  lab: {
    type: 'lab',
    name: '연구소',
    icon: '🔬',
    description: '연구개발 거점. 연구 속도와 동시 연구 슬롯을 늘립니다.',
    baseCost: 2_500_000_000,
    buildDays: 75,
    upkeepMonthly: 110_000_000,
    upgradeCostFactor: 1.65,
    effect: '연구 속도 +10%, 연구 슬롯 +0.5',
  },
  logistics: {
    type: 'logistics',
    name: '물류센터',
    icon: '📦',
    description: '재고와 원가를 관리합니다. 재고 한도와 원가 절감 효과.',
    baseCost: 1_800_000_000,
    buildDays: 60,
    upkeepMonthly: 70_000_000,
    upgradeCostFactor: 1.6,
    effect: '재고 +6억, 원가 -1%',
  },
  office: {
    type: 'office',
    name: '사무실',
    icon: '🏢',
    description: '영업과 관리 인력을 수용합니다.',
    baseCost: 1_200_000_000,
    buildDays: 45,
    upkeepMonthly: 45_000_000,
    upgradeCostFactor: 1.5,
    effect: '관리 인력 +20명, 판매 +2%',
  },
  branch: {
    type: 'branch',
    name: '해외 지사',
    icon: '🌐',
    description: '해외 시장 접근. 수요와 브랜드 확장에 기여합니다.',
    baseCost: 6_000_000_000,
    buildDays: 120,
    upkeepMonthly: 240_000_000,
    upgradeCostFactor: 1.8,
    effect: '수요 +6%, 브랜드 성장 +5%',
  },
};

export const FACILITY_LIST = Object.values(FACILITIES);

export const RESEARCH_DEFS: Record<
  'product' | 'process' | 'quality' | 'cost' | 'patent' | 'innovation',
  { name: string; description: string; costMonthly: number; durationDays: number; icon: string }
> = {
  product: {
    name: '신제품 개발',
    description: '완료 시 새 제품을 출시합니다. 품질은 현재 기술력과 연구 투자에 비례합니다.',
    costMonthly: 150_000_000,
    durationDays: 120,
    icon: '📱',
  },
  process: {
    name: '생산 기술',
    description: '생산 능력을 영구적으로 향상합니다.',
    costMonthly: 90_000_000,
    durationDays: 90,
    icon: '🏭',
  },
  quality: {
    name: '품질 개선',
    description: '모든 제품의 품질을 높입니다.',
    costMonthly: 100_000_000,
    durationDays: 100,
    icon: '✅',
  },
  cost: {
    name: '원가 절감',
    description: '모든 제품의 생산 원가를 낮춥니다.',
    costMonthly: 80_000_000,
    durationDays: 80,
    icon: '📉',
  },
  patent: {
    name: '특허 개발',
    description: '특허 포트폴리오를 늘려 기술 경쟁력과 브랜드를 강화합니다.',
    costMonthly: 70_000_000,
    durationDays: 70,
    icon: '📜',
  },
  innovation: {
    name: '기술 혁신',
    description: '기업 기술 수준을 크게 끌어올립니다.',
    costMonthly: 180_000_000,
    durationDays: 150,
    icon: '🚀',
  },
};
