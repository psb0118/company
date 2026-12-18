import type {
  AIProfile,
  Company,
  Difficulty,
  Facility,
  FacilityType,
  FoundingConfig,
  IndustryId,
  Product,
  WorldState,
} from '../types/game';
import { DEPARTMENT_META, DEPARTMENT_META as DEPTS, INDUSTRY_IDS, SAVE_VERSION, STRATEGY_META, TAX_RATE } from './constants';
import { FACILITIES, INDUSTRIES } from './data/industries';
import { COMPANY_COLORS, randomCity, randomPersonName, randomProductName } from './data/names';
import { currentReferencePrice, initializeEconomy } from './economy';
import { makeEmployee } from './employees';
import { createProduct } from './research';
import { addCash, creditRatingOf, productUnitCost } from './finance';
import { recomputeMarket } from './market';
import { allocatePosition } from './city';
import { clamp, makeId, mulberry32, monthLabel } from './rng';

const AI_SEEDS: Array<{
  name: string;
  industry: IndustryId;
  glyph: string;
  color: string;
  personality: AIProfile['personality'];
  risk: number;
  strategy: Company['strategy'];
  city: string;
}> = [
  { name: '한빛테크', industry: 'it', glyph: '💠', color: '#38bdf8', personality: 'aggressive', risk: 0.8, strategy: 'growth', city: '서울' },
  { name: '대성모터스', industry: 'auto', glyph: '🚗', color: '#f97316', personality: 'balanced', risk: 0.55, strategy: 'profit', city: '울산' },
  { name: '한강금융', industry: 'finance', glyph: '🏦', color: '#a78bfa', personality: 'cautious', risk: 0.35, strategy: 'profit', city: '서울' },
  { name: '알파바이오', industry: 'bio', glyph: '🧬', color: '#34d399', personality: 'visionary', risk: 0.72, strategy: 'innovation', city: '대전' },
  { name: '미래로', industry: 'retail', glyph: '🛒', color: '#facc15', personality: 'balanced', risk: 0.5, strategy: 'brand', city: '인천' },
  { name: '그린웨이브', industry: 'energy', glyph: '⚡', color: '#fb7185', personality: 'visionary', risk: 0.65, strategy: 'innovation', city: '부산' },
  { name: '세종산업', industry: 'manufacturing', glyph: '⚙️', color: '#94a3b8', personality: 'frugal', risk: 0.4, strategy: 'cost', city: '창원' },
  { name: '스카이라인', industry: 'construction', glyph: '🏗', color: '#d97706', personality: 'aggressive', risk: 0.7, strategy: 'growth', city: '서울' },
  { name: '비전미디어', industry: 'media', glyph: '🎬', color: '#e879f9', personality: 'visionary', risk: 0.75, strategy: 'brand', city: '서울' },
  { name: '글로벌로지스', industry: 'logistics', glyph: '🚢', color: '#2dd4bf', personality: 'frugal', risk: 0.45, strategy: 'cost', city: '부산' },
];

const DIFFICULTY_AI_SCALE: Record<Difficulty, number> = {
  easy: 0.6,
  normal: 1,
  hard: 1.45,
};

function departmentMix(company: Company, world: WorldState, count: number): void {
  const priorities: Array<Company['employees'][number]['department']> = [
    'executive',
    'production',
    'sales',
    'marketing',
    'rnd',
    'finance',
    'hr',
    'strategy',
    'logistics',
  ];
  for (let index = 0; index < count; index += 1) {
    const department = priorities[index % priorities.length];
    company.employees.push(makeEmployee(world, company, department));
  }
}

function makeFacility(world: WorldState, type: FacilityType, level: number, built = true): Facility {
  const position = allocatePosition(world);
  return {
    id: makeId('fac'),
    type,
    name: `${FACILITIES[type].name}`,
    level,
    constructionDaysLeft: built ? 0 : FACILITIES[type].buildDays,
    builtDay: 0,
    x: position.x,
    z: position.z,
  };
}

export function createNewGame(config: FoundingConfig): WorldState {
  const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
  const rand = mulberry32(seed);
  const industry = INDUSTRIES[config.industry];
  const strategy = STRATEGY_META[config.strategy] ?? STRATEGY_META.growth;

  const world: WorldState = {
    saveVersion: SAVE_VERSION,
    seed,
    rngState: seed,
    createdAt: new Date().toISOString(),
    lastSavedAt: null,
    difficulty: config.difficulty,
    clock: { day: 0, speed: 0, paused: true },
    economy: initializeEconomy({} as WorldState),
    industries: {} as WorldState['industries'],
    companies: [],
    playerId: '',
    market: {} as WorldState['market'],
    news: [],
    effects: [],
    settings: {
      autoSaveEnabled: true,
      autoSaveEveryDays: 10,
      notifications: true,
      targetInventoryDays: 12,
    },
    stats: {
      totalEmployees: 0,
      totalFacilities: 0,
      cityDevelopment: 0,
      lastAutoSaveDay: 0,
      daysSimulated: 0,
    },
  };

  for (const id of INDUSTRY_IDS) {
    const def = INDUSTRIES[id];
    world.industries[id] = {
      id,
      marketSize: def.marketSize,
      growthRate: 0.02,
      demandIndex: 1,
      avgPrice: def.referencePrice,
    };
  }

  const player: Company = {
    id: makeId('co'),
    name: config.companyName.trim(),
    ceoName: config.ceoName.trim() || '대표이사',
    isPlayer: true,
    industry: config.industry,
    description: config.description,
    strategy: config.strategy,
    logoGlyph: config.logoGlyph,
    color: config.color,
    hqCity: config.hqCity || '서울',
    foundedDay: 0,
    cash: 0,
    debt: 0,
    loans: [],
    creditRating: 'BBB',
    brand: industry.startBrand + strategy.brandBonus,
    tech: 24 + strategy.techBonus,
    reputation: 50,
    costReduction: strategy.costBonus,
    patents: 0,
    employees: [],
    products: [],
    facilities: [],
    research: [],
    marketingBudgetMonthly: 30_000_000,
    benefitsRate: 0.08,
    sharePrice: 0,
    sharesOutstanding: 100_000_000,
    ipoDone: false,
    dividendPayoutRate: 0.1,
    ledger: [],
    monthly: [],
    annual: [],
    currentMonth: {
      revenue: 0,
      cogs: 0,
      salaries: 0,
      marketing: 0,
      rnd: 0,
      upkeep: 0,
      interest: 0,
      tax: 0,
      other: 0,
      unitsProduced: 0,
      unitsSold: 0,
    },
    taxLossCarryforward: 0,
    startingCash: config.initialCapital,
    bankrupt: false,
    bankruptDay: null,
    ai: null,
    lastMonthlyRevenue: 0,
    lastMonthlyNetIncome: 0,
    cashNegativeDays: 0,
    departmentTargets: {
      executive: 2,
      hr: 2,
      rnd: 3,
      production: 4,
      marketing: 2,
      sales: 2,
      finance: 1,
      strategy: 1,
      logistics: 1,
    },
  };

  world.companies.push(player);
  world.playerId = player.id;

  // Starting HQ is part of the founding package.
  player.facilities.push(makeFacility(world, 'hq', 1));
  if (config.initialCapital >= 200_000_000_000) {
    const factory = makeFacility(world, 'factory', 1);
    player.facilities.push(factory);
  }
  if (config.initialCapital >= 500_000_000_000) {
    player.facilities.push(makeFacility(world, 'logistics', 1));
  }

  addCash(player, config.initialCapital, 'equity', '초기 자본금', 0);

  const foundingStaff = 12 + (config.initialCapital >= 200_000_000_000 ? 4 : 0);
  departmentMix(player, world, foundingStaff);

  const flagship: Product = createProduct(player, world, {
    name: randomProductName(config.industry, rand),
    industry: config.industry,
    quality: industry.startQuality,
    price: Math.round(currentReferencePrice(world, config.industry) * 1.02),
    techLevel: 26,
  });
  flagship.inventoryUnits = 180;
  flagship.inventoryCostBasis = flagship.inventoryUnits * productUnitCost(player, flagship, world);
  flagship.productionShare = 1;
  player.products.push(flagship);
  player.lastMonthlyRevenue = 0;

  const rivalSeed = AI_SEEDS.find((item) => item.industry === config.industry) ?? AI_SEEDS[0];
  const secondRivalSeed = {
    name: '오리진웍스',
    industry: config.industry,
    glyph: '⚔',
    color: '#f472b6',
    personality: 'aggressive' as const,
    risk: 0.66,
    strategy: 'growth' as const,
    city: '성남',
  };
  const otherSeeds = AI_SEEDS.filter((item) => item.name !== rivalSeed.name).slice(0, 5);
  const aiSeeds = [rivalSeed, secondRivalSeed, ...otherSeeds];
  const scale = DIFFICULTY_AI_SCALE[config.difficulty];

  aiSeeds.forEach((seedDef, index) => {
    const def = INDUSTRIES[seedDef.industry];
    const rivalScale = index === 1 ? 0.62 : 1;
    const ai: Company = {
      id: makeId('co'),
      name: seedDef.name,
      ceoName: randomPersonName(rand),
      isPlayer: false,
      industry: seedDef.industry,
      description: `${def.name} 분야의 선도 기업. ${def.description}`,
      strategy: seedDef.strategy,
      logoGlyph: seedDef.glyph,
      color: seedDef.color,
      hqCity: seedDef.city,
      foundedDay: -Math.floor(3000 + rand() * 5000),
      cash: (2.5e11 + rand() * 7e11) * scale * rivalScale,
      debt: 1e11 * scale * rivalScale,
      loans: [],
      creditRating: 'A',
      brand: 38 + rand() * 26,
      tech: 42 + rand() * 24,
      reputation: 55 + rand() * 20,
      costReduction: seedDef.strategy === 'cost' ? 0.08 : 0.02,
      patents: Math.floor(rand() * 30),
      employees: [],
      products: [],
      facilities: [],
      research: [],
      marketingBudgetMonthly: 4e8 * scale * rivalScale,
      benefitsRate: 0.1,
      sharePrice: 0,
      sharesOutstanding: 500_000_000,
      ipoDone: true,
      dividendPayoutRate: 0.15,
      ledger: [],
      monthly: [],
      annual: [],
      currentMonth: {
        revenue: 0,
        cogs: 0,
        salaries: 0,
        marketing: 0,
        rnd: 0,
        upkeep: 0,
        interest: 0,
        tax: 0,
        other: 0,
        unitsProduced: 0,
        unitsSold: 0,
      },
      taxLossCarryforward: 0,
      startingCash: 0,
      bankrupt: false,
      bankruptDay: null,
      ai: {
        personality: seedDef.personality,
        riskAppetite: seedDef.risk,
        preferredStrategy: seedDef.strategy,
        aggression: 0.4 + rand() * 0.5,
        lastDecisionDay: 0,
        targetIndustry: seedDef.industry,
      },
      lastMonthlyRevenue: 0,
      lastMonthlyNetIncome: 0,
      cashNegativeDays: 0,
      departmentTargets: {
        executive: 3,
        hr: 3,
        rnd: 7,
        production: 8,
        marketing: 4,
        sales: 5,
        finance: 3,
        strategy: 2,
        logistics: 3,
      },
    };

    world.companies.push(ai);
    ai.facilities.push(makeFacility(world, 'hq', 2 + (index % 2)));
    const factoryCount = 2 + Math.floor(rand() * 3);
    for (let f = 0; f < factoryCount; f += 1) ai.facilities.push(makeFacility(world, 'factory', 1 + Math.floor(rand() * 3)));
    ai.facilities.push(makeFacility(world, 'lab', 1 + Math.floor(rand() * 2)));
    ai.facilities.push(makeFacility(world, 'logistics', 1));
    ai.facilities.push(makeFacility(world, 'office', 1));
    if (rand() < 0.4) ai.facilities.push(makeFacility(world, 'branch', 1));

    const staff = Math.round((26 + rand() * 18) * Math.min(1.4, scale) * (index === 1 ? 0.7 : 1));
    for (let s = 0; s < staff; s += 1) {
      const depts = Object.keys(DEPTS) as Array<keyof typeof DEPTS>;
      const dept = depts[s % depts.length];
      ai.employees.push(makeEmployee(world, ai, dept, { skill: 45 + Math.round(rand() * 30) }));
    }

    const productCount = 2 + (rand() < 0.4 ? 1 : 0);
    for (let p = 0; p < productCount; p += 1) {
      const product = createProduct(ai, world, {
        name: randomProductName(seedDef.industry, rand),
        industry: seedDef.industry,
        quality: clamp(52 + rand() * 18 + ai.tech * 0.12, 40, 88),
        price: Math.round(currentReferencePrice(world, seedDef.industry) * (0.94 + rand() * 0.18)),
        techLevel: clamp(ai.tech - 6 + rand() * 10, 20, 92),
      });
      product.brand = ai.brand * (0.8 + rand() * 0.3);
      product.inventoryUnits = Math.round(product.dailyDemand || 200);
      product.inventoryCostBasis = product.inventoryUnits * productUnitCost(ai, product, world);
      product.productionShare = 1 / productCount;
      ai.products.push(product);
    }

    ai.loans.push({
      id: makeId('loan'),
      principal: ai.debt,
      balance: ai.debt,
      rateAnnual: 0.048,
      takenDay: -540,
      termMonths: 48,
    });
  });

  world.economy.interestRate = 3.25;
  world.economy.inflation = 2.4;
  world.economy.history.push({
    month: 0,
    label: monthLabel(0),
    gdpGrowth: world.economy.gdpGrowth,
    interestRate: world.economy.interestRate,
    inflation: world.economy.inflation,
    unemployment: world.economy.unemployment,
    consumerConfidence: world.economy.consumerConfidence,
    commodityIndex: world.economy.commodityIndex,
    exchangeRate: world.economy.exchangeRate,
    cycle: world.economy.cycle,
  });

  for (const company of world.companies) {
    company.creditRating = creditRatingOf(company, world);
    for (const loan of company.loans) {
      void loan;
    }
  }

  // Warm up market demand and monthly figures for the first UI render.
  recomputeMarket(world);
  for (const company of world.companies) {
    const revenue = company.products.reduce((total, product) => total + product.dailyDemand * product.price * 30, 0);
    company.lastMonthlyRevenue = revenue;
    company.lastMonthlyNetIncome = revenue * 0.1;
    company.sharePrice = Math.max(1000, (company.cash + revenue * 6) / Math.max(1, company.sharesOutstanding));
  }

  world.news.push({
    id: makeId('news'),
    day: 0,
    date: '2026.01.01',
    category: 'company',
    title: `${player.name}, 창업`,
    body: `${departmentsSummary(player)}과 함께 ${industry.name} 시장에 진출했습니다. 초기 자본금 ${(config.initialCapital / 1e8).toFixed(0)}억원.`,
    importance: 3,
  });
  world.news.push({
    id: makeId('news'),
    day: 0,
    date: '2026.01.01',
    category: 'economy',
    title: '세계 경제, 완만한 확장 국면',
    body: `GDP 성장률 ${world.economy.gdpGrowth.toFixed(1)}%, 기준금리 ${world.economy.interestRate.toFixed(2)}%, 물가 상승률 ${world.economy.inflation.toFixed(1)}%.`,
    importance: 2,
  });

  world.stats.totalEmployees = world.companies.reduce((total, company) => total + company.employees.length, 0);
  world.stats.totalFacilities = world.companies.reduce((total, company) => total + company.facilities.length, 0);

  void TAX_RATE;
  void COMPANY_COLORS;
  void randomCity;
  void DEPARTMENT_META;

  return world;
}

function departmentsSummary(company: Company): string {
  return `${company.employees.length}명의 직원`;
}

export function suggestedCompanyColor(index: number): string {
  return COMPANY_COLORS[index % COMPANY_COLORS.length];
}
