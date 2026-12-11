import type { ScreenId } from '../types/game';

export interface NavItem {
  id: ScreenId;
  label: string;
  icon: string;
  hint: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const NAVIGATION: NavGroup[] = [
  {
    title: '개요',
    items: [
      { id: 'dashboard', label: '대시보드', icon: '▦', hint: '기업 현황 한눈에 보기' },
      { id: 'city', label: '도시', icon: '◈', hint: '3D 도시와 시설' },
    ],
  },
  {
    title: '기업',
    items: [
      { id: 'company', label: '기업 정보', icon: '🏢', hint: '기업 개요와 주식' },
      { id: 'org', label: '조직 및 인사', icon: '👥', hint: '직원 채용과 관리' },
      { id: 'departments', label: '부서 관리', icon: '🗂', hint: '부서별 성과와 인력' },
    ],
  },
  {
    title: '사업',
    items: [
      { id: 'products', label: '제품 관리', icon: '📦', hint: '제품 가격과 포트폴리오' },
      { id: 'production', label: '생산 관리', icon: '🏭', hint: '생산 능력과 재고' },
      { id: 'rnd', label: '연구개발', icon: '🔬', hint: '기술 투자와 특허' },
      { id: 'marketing', label: '마케팅', icon: '📣', hint: '브랜드와 캠페인' },
    ],
  },
  {
    title: '시장',
    items: [
      { id: 'finance', label: '재무 관리', icon: '💰', hint: '재무제표와 자금 조달' },
      { id: 'market', label: '시장 분석', icon: '📊', hint: '산업과 점유율' },
      { id: 'competitors', label: '경쟁사', icon: '⚔', hint: 'AI 기업 분석과 인수' },
      { id: 'economy', label: '세계 경제', icon: '🌐', hint: '경기 지표와 전망' },
    ],
  },
  {
    title: '성장',
    items: [
      { id: 'expansion', label: '기업 확장', icon: '🚀', hint: '신사업과 M&A' },
      { id: 'settings', label: '게임 설정', icon: '⚙', hint: '저장과 환경 설정' },
    ],
  },
];

export const SCREEN_TITLES: Record<ScreenId, { title: string; subtitle: string }> = {
  dashboard: { title: '경영 대시보드', subtitle: '기업 성과와 주요 지표를 확인합니다' },
  city: { title: '도시', subtitle: '시설과 도시 발전 현황' },
  company: { title: '기업 정보', subtitle: '기업 개요, 전략, 주식 정보' },
  org: { title: '조직 및 인사', subtitle: '인재를 채용하고 조직을 관리합니다' },
  departments: { title: '부서 관리', subtitle: '부서별 성과와 인력 배치' },
  products: { title: '제품 관리', subtitle: '제품 가격, 품질, 생산 비중' },
  production: { title: '생산 관리', subtitle: '생산 능력, 재고, 시설' },
  rnd: { title: '연구개발', subtitle: '기술 투자와 연구 프로젝트' },
  marketing: { title: '마케팅', subtitle: '브랜드 가치와 캠페인' },
  finance: { title: '재무 관리', subtitle: '재무제표, 대출, 자본 조달' },
  market: { title: '시장 분석', subtitle: '산업 규모와 시장 점유율' },
  competitors: { title: '경쟁사', subtitle: 'AI 경쟁 기업의 전략과 성과' },
  economy: { title: '세계 경제', subtitle: '거시 경제 지표와 산업 전망' },
  expansion: { title: '기업 확장', subtitle: '신규 시장, M&A, 글로벌 진출' },
  settings: { title: '게임 설정', subtitle: '저장, 불러오기, 게임 환경' },
};
