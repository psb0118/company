export type IndustryId =
  | 'it'
  | 'auto'
  | 'finance'
  | 'bio'
  | 'retail'
  | 'energy'
  | 'manufacturing'
  | 'construction'
  | 'media'
  | 'logistics';

export type DepartmentId =
  | 'executive'
  | 'hr'
  | 'rnd'
  | 'production'
  | 'marketing'
  | 'sales'
  | 'finance'
  | 'strategy'
  | 'logistics';

export type RankId = 'staff' | 'senior' | 'manager' | 'deputy' | 'director' | 'executive';

export type StrategyId = 'growth' | 'profit' | 'innovation' | 'brand' | 'cost';

export type FacilityType = 'hq' | 'factory' | 'lab' | 'logistics' | 'office' | 'branch';

export type ResearchType = 'product' | 'process' | 'quality' | 'cost' | 'patent' | 'innovation';

export type CreditRating = 'AAA' | 'AA' | 'A' | 'BBB' | 'BB' | 'B' | 'CCC' | 'D';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type Speed = 0 | 1 | 2 | 3 | 5;

export type TransactionCategory =
  | 'revenue'
  | 'cogs'
  | 'salary'
  | 'marketing'
  | 'rnd'
  | 'upkeep'
  | 'interest'
  | 'tax'
  | 'capex'
  | 'loan'
  | 'repayment'
  | 'equity'
  | 'dividend'
  | 'acquisition'
  | 'sale-asset'
  | 'grant'
  | 'other';

export interface Employee {
  id: string;
  name: string;
  rank: RankId;
  department: DepartmentId;
  skill: number;
  experience: number;
  salaryMonthly: number;
  productivity: number;
  satisfaction: number;
  hiredDay: number;
  executive: boolean;
}

export interface Product {
  id: string;
  name: string;
  industry: IndustryId;
  price: number;
  baseCost: number;
  quality: number;
  techLevel: number;
  brand: number;
  inventoryUnits: number;
  /** Total historical production cost carried by the units currently in inventory. */
  inventoryCostBasis?: number;
  productionUnits: number;
  soldUnits: number;
  lostUnits: number;
  revenueTotal: number;
  costTotal: number;
  launchedDay: number;
  status: 'active' | 'discontinued';
  productionShare: number;
  researchQualityBonus: number;
  dailyDemand: number;
  marketShare: number;
  relativeShare: number;
}

export interface Facility {
  id: string;
  type: FacilityType;
  name: string;
  level: number;
  constructionDaysLeft: number;
  builtDay: number;
  x: number;
  z: number;
}

export interface Loan {
  id: string;
  principal: number;
  balance: number;
  rateAnnual: number;
  takenDay: number;
  termMonths: number;
}

export interface Transaction {
  id: string;
  day: number;
  category: TransactionCategory;
  amount: number;
  balanceAfter: number;
  memo: string;
}

export interface MonthAccumulator {
  revenue: number;
  cogs: number;
  salaries: number;
  marketing: number;
  rnd: number;
  upkeep: number;
  interest: number;
  tax: number;
  other: number;
  unitsProduced: number;
  unitsSold: number;
}

export interface AnnualRecord {
  year: number;
  label: string;
  revenue: number;
  operatingProfit: number;
  netIncome: number;
  cash: number;
  equity: number;
  employees: number;
  marketShare: number;
}

export interface MonthlyRecord extends MonthAccumulator {
  month: number;
  label: string;
  startDay: number;
  endDay: number;
  grossProfit: number;
  operatingProfit: number;
  netIncome: number;
  cashEnd: number;
  debtEnd: number;
  assetsEnd: number;
  equityEnd: number;
  sharePrice: number;
  marketShare: number;
}

export interface ResearchProject {
  id: string;
  type: ResearchType;
  name: string;
  budgetMonthly: number;
  durationDays: number;
  progressDays: number;
  qualityTarget: number;
  startDay: number;
  targetIndustry: IndustryId;
  productName: string;
  completed: boolean;
}

export interface AIProfile {
  personality: 'aggressive' | 'balanced' | 'cautious' | 'visionary' | 'frugal';
  riskAppetite: number;
  preferredStrategy: StrategyId;
  aggression: number;
  lastDecisionDay: number;
  nextDecisionDay?: number;
  targetIndustry: IndustryId | null;
  strategyCandidate?: StrategyId;
  strategyCandidateSinceDay?: number;
  strategyChangedDay?: number;
  crisisStage?: number;
  lastRestructureDay?: number;
}

export interface Company {
  id: string;
  name: string;
  ceoName: string;
  isPlayer: boolean;
  industry: IndustryId;
  description: string;
  strategy: StrategyId;
  logoGlyph: string;
  color: string;
  hqCity: string;
  foundedDay: number;
  cash: number;
  debt: number;
  loans: Loan[];
  creditRating: CreditRating;
  brand: number;
  tech: number;
  reputation: number;
  costReduction: number;
  patents: number;
  employees: Employee[];
  products: Product[];
  facilities: Facility[];
  research: ResearchProject[];
  marketingBudgetMonthly: number;
  benefitsRate: number;
  sharePrice: number;
  sharesOutstanding: number;
  ipoDone: boolean;
  dividendPayoutRate: number;
  ledger: Transaction[];
  monthly: MonthlyRecord[];
  annual: AnnualRecord[];
  currentMonth: MonthAccumulator;
  taxLossCarryforward: number;
  startingCash: number;
  bankrupt: boolean;
  bankruptDay: number | null;
  ai: AIProfile | null;
  lastMonthlyRevenue: number;
  lastMonthlyNetIncome: number;
  cashNegativeDays: number;
  departmentTargets: Record<DepartmentId, number>;
}

export interface IndustryState {
  id: IndustryId;
  marketSize: number;
  growthRate: number;
  demandIndex: number;
  avgPrice: number;
}

export interface EconomySnapshot {
  month: number;
  label: string;
  gdpGrowth: number;
  interestRate: number;
  inflation: number;
  unemployment: number;
  consumerConfidence: number;
  commodityIndex: number;
  exchangeRate: number;
  cycle: CyclePhase;
}

export type CyclePhase = 'expansion' | 'peak' | 'recession' | 'trough';

export interface EconomyState {
  gdpGrowth: number;
  interestRate: number;
  inflation: number;
  unemployment: number;
  consumerConfidence: number;
  commodityIndex: number;
  exchangeRate: number;
  cycle: CyclePhase;
  cycleMonthsLeft: number;
  priceLevel: number;
  history: EconomySnapshot[];
}

export interface NewsItem {
  id: string;
  day: number;
  date: string;
  category: 'economy' | 'company' | 'market' | 'event' | 'finance';
  title: string;
  body: string;
  importance: 1 | 2 | 3;
}

export interface MarketEntry {
  companyId: string;
  companyName: string;
  color: string;
  share: number;
  revenue: number;
  isPlayer: boolean;
}

export interface MarketSnapshot {
  industry: IndustryId;
  dailyRevenue: number;
  totalShareTracked: number;
  entries: MarketEntry[];
  updatedDay: number;
}

export interface ActiveEffect {
  id: string;
  label: string;
  daysLeft: number;
  demandMultiplier: number;
  costMultiplier: number;
  productionMultiplier: number;
  interestDelta: number;
  companyId?: string;
  industry?: IndustryId;
}

export interface Holding {
  /** Listing owner uid. One holding per external company. */
  id: string;
  ownerUid: string;
  ownerName: string;
  companyName: string;
  industry: IndustryId;
  logoGlyph: string;
  color: string;
  stakePercent: number;
  invested: number;
  monthlyDividend: number;
  paymentsLeft: number;
  lastPaidMonth: number;
  acquiredDay: number;
}

export interface PendingPurchase {
  /** Seller uid. At most one pending purchase per seller. */
  id: string;
  sellerUid: string;
  sellerName: string;
  companyName: string;
  stakePercent: number;
  price: number;
  monthlyDividend: number;
  createdAt: string;
}

export interface GameSettings {
  autoSaveEnabled: boolean;
  autoSaveEveryDays: number;
  notifications: boolean;
  targetInventoryDays: number;
}

export interface WorldClock {
  day: number;
  speed: Speed;
  paused: boolean;
}

export interface WorldState {
  saveVersion: number;
  seed: number;
  rngState: number;
  createdAt: string;
  lastSavedAt: string | null;
  difficulty: Difficulty;
  clock: WorldClock;
  economy: EconomyState;
  industries: Record<IndustryId, IndustryState>;
  companies: Company[];
  playerId: string;
  /** Last simulation day on which the quarterly AI entrant roll was evaluated. */
  lastAIEntrantCheckDay?: number;
  market: Record<IndustryId, MarketSnapshot>;
  news: NewsItem[];
  effects: ActiveEffect[];
  settings: GameSettings;
  holdings?: Holding[];
  pendingPurchases?: PendingPurchase[];
  stats: {
    totalEmployees: number;
    totalFacilities: number;
    cityDevelopment: number;
    lastAutoSaveDay: number;
    daysSimulated: number;
  };
}

export interface FoundingConfig {
  companyName: string;
  ceoName: string;
  logoGlyph: string;
  color: string;
  hqCity: string;
  industry: IndustryId;
  initialCapital: number;
  description: string;
  strategy: StrategyId;
  difficulty: Difficulty;
}

export interface ActionResult {
  ok: boolean;
  message: string;
}

export type ScreenId =
  | 'dashboard'
  | 'company'
  | 'org'
  | 'departments'
  | 'products'
  | 'production'
  | 'rnd'
  | 'marketing'
  | 'finance'
  | 'market'
  | 'competitors'
  | 'economy'
  | 'expansion'
  | 'city'
  | 'settings';
