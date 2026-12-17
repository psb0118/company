import type { DepartmentId, IndustryId, RankId } from '../types/game';

export const SAVE_VERSION = 1;
export const BASE_DAY_MS = 3000;
export const DAYS_PER_MONTH = 30;
export const DAYS_PER_YEAR = 360;
export const START_YEAR = 2026;
export const HISTORY_MONTHS = 60;
export const TAX_RATE = 0.22;
export const MAX_FACILITY_LEVEL = 5;

export const SPEEDS: Array<{ value: 0 | 1 | 2 | 3 | 5; label: string }> = [
  { value: 0, label: '정지' },
  { value: 1, label: '1x' },
  { value: 2, label: '2x' },
  { value: 3, label: '3x' },
  { value: 5, label: '5x' },
];

export const INDUSTRY_IDS: IndustryId[] = [
  'it',
  'auto',
  'finance',
  'bio',
  'retail',
  'energy',
  'manufacturing',
  'construction',
  'media',
  'logistics',
];

export const DEPARTMENT_META: Record<DepartmentId, { name: string; short: string; icon: string; ideal: number }> = {
  executive: { name: '경영진', short: '경영', icon: '🏛', ideal: 3 },
  hr: { name: '인사', short: '인사', icon: '👥', ideal: 4 },
  rnd: { name: '연구개발', short: 'R&D', icon: '🔬', ideal: 8 },
  production: { name: '생산', short: '생산', icon: '🏭', ideal: 10 },
  marketing: { name: '마케팅', short: '마케팅', icon: '📣', ideal: 5 },
  sales: { name: '영업', short: '영업', icon: '🤝', ideal: 6 },
  finance: { name: '재무', short: '재무', icon: '💰', ideal: 4 },
  strategy: { name: '전략기획', short: '전략', icon: '🧭', ideal: 3 },
  logistics: { name: '물류', short: '물류', icon: '🚚', ideal: 4 },
};

export const RANKS: Array<{ id: RankId; name: string; baseSalary: number; order: number }> = [
  { id: 'staff', name: '사원', baseSalary: 3_600_000, order: 0 },
  { id: 'senior', name: '대리', baseSalary: 4_600_000, order: 1 },
  { id: 'manager', name: '과장', baseSalary: 6_000_000, order: 2 },
  { id: 'deputy', name: '차장', baseSalary: 7_400_000, order: 3 },
  { id: 'director', name: '부장', baseSalary: 9_200_000, order: 4 },
  { id: 'executive', name: '임원', baseSalary: 15_000_000, order: 5 },
];

export const CREDIT_RATINGS: Array<{ rating: string; maxDebtRatio: number; spread: number }> = [
  { rating: 'AAA', maxDebtRatio: 3.0, spread: 0.012 },
  { rating: 'AA', maxDebtRatio: 2.5, spread: 0.018 },
  { rating: 'A', maxDebtRatio: 2.0, spread: 0.026 },
  { rating: 'BBB', maxDebtRatio: 1.5, spread: 0.036 },
  { rating: 'BB', maxDebtRatio: 1.0, spread: 0.052 },
  { rating: 'B', maxDebtRatio: 0.6, spread: 0.075 },
  { rating: 'CCC', maxDebtRatio: 0.3, spread: 0.11 },
];

export const STRATEGY_META: Record<
  string,
  { name: string; description: string; brandBonus: number; costBonus: number; techBonus: number; demandBonus: number }
> = {
  growth: {
    name: '공격적 성장',
    description: '시장 점유율과 매출 성장을 우선합니다.',
    brandBonus: 6,
    costBonus: 0,
    techBonus: 0,
    demandBonus: 0.04,
  },
  profit: {
    name: '수익성 우선',
    description: '비용을 통제하고 이익률을 높입니다.',
    brandBonus: 0,
    costBonus: 0.05,
    techBonus: 0,
    demandBonus: 0,
  },
  innovation: {
    name: '기술 혁신',
    description: '연구개발에 집중해 제품 경쟁력을 확보합니다.',
    brandBonus: 0,
    costBonus: 0,
    techBonus: 6,
    demandBonus: 0,
  },
  brand: {
    name: '브랜드 마케팅',
    description: '브랜드 가치로 프리미엄 수요를 만듭니다.',
    brandBonus: 10,
    costBonus: 0,
    techBonus: 0,
    demandBonus: 0.02,
  },
  cost: {
    name: '원가 절감',
    description: '효율적인 생산으로 가격 경쟁력을 확보합니다.',
    brandBonus: 0,
    costBonus: 0.1,
    techBonus: 0,
    demandBonus: 0,
  },
};
