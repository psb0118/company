import { z } from 'zod';
import type { WorldState } from '../types/game';
import { SAVE_VERSION } from './constants';
import { reconcileWorld } from './engine';

const finite = () => z.number().finite();

export const EmployeeSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    rank: z.enum(['staff', 'senior', 'manager', 'deputy', 'director', 'executive']),
    department: z.enum(['executive', 'hr', 'rnd', 'production', 'marketing', 'sales', 'finance', 'strategy', 'logistics']),
    skill: finite(),
    experience: finite(),
    salaryMonthly: finite().nonnegative(),
    productivity: finite(),
    satisfaction: finite(),
    hiredDay: finite(),
    executive: z.boolean(),
  })
  .passthrough();

export const ProductSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    industry: z.enum(['it', 'auto', 'finance', 'bio', 'retail', 'energy', 'manufacturing', 'construction', 'media', 'logistics']),
    price: finite().positive(),
    baseCost: finite().nonnegative(),
    quality: finite(),
    techLevel: finite(),
    brand: finite(),
    inventoryUnits: finite(),
    productionUnits: finite(),
    soldUnits: finite(),
    lostUnits: finite(),
    revenueTotal: finite(),
    costTotal: finite(),
    launchedDay: finite(),
    status: z.enum(['active', 'discontinued']),
    productionShare: finite(),
    researchQualityBonus: finite(),
  })
  .passthrough();

export const FacilitySchema = z
  .object({
    id: z.string().min(1),
    type: z.enum(['hq', 'factory', 'lab', 'logistics', 'office', 'branch']),
    name: z.string().min(1),
    level: z.number().int().min(1).max(5),
    constructionDaysLeft: finite().min(0),
    builtDay: finite(),
    x: finite(),
    z: finite(),
  })
  .passthrough();

export const CompanySchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1).max(60),
    isPlayer: z.boolean(),
    industry: z.enum(['it', 'auto', 'finance', 'bio', 'retail', 'energy', 'manufacturing', 'construction', 'media', 'logistics']),
    cash: finite(),
    debt: finite(),
    employees: z.array(EmployeeSchema),
    products: z.array(ProductSchema),
    facilities: z.array(FacilitySchema),
    monthly: z.array(z.object({ label: z.string(), netIncome: finite(), revenue: finite() }).passthrough()),
    ledger: z.array(z.object({ amount: finite(), day: finite() }).passthrough()),
    bankrupt: z.boolean(),
    sharePrice: finite(),
    sharesOutstanding: finite().positive(),
    research: z.array(z.object({ id: z.string(), progressDays: finite(), durationDays: finite() }).passthrough()),
    loans: z.array(z.object({ id: z.string(), balance: finite() }).passthrough()),
    currentMonth: z
      .object({
        revenue: finite(),
        cogs: finite(),
        salaries: finite(),
        marketing: finite(),
        rnd: finite(),
        upkeep: finite(),
        interest: finite(),
        tax: finite(),
        other: finite(),
        unitsProduced: finite(),
        unitsSold: finite(),
      })
      .passthrough(),
  })
  .passthrough();

export const WorldSchema = z
  .object({
    saveVersion: z.number().int().min(1).max(SAVE_VERSION),
    seed: finite(),
    rngState: finite(),
    createdAt: z.string(),
    difficulty: z.enum(['easy', 'normal', 'hard']),
    clock: z.object({ day: z.number().int().min(0), speed: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(5)]), paused: z.boolean() }),
    economy: z
      .object({
        gdpGrowth: finite(),
        interestRate: finite().min(0).max(30),
        inflation: finite().min(-20).max(50),
        unemployment: finite().min(0).max(50),
        consumerConfidence: finite().min(0).max(150),
        commodityIndex: finite().positive(),
        exchangeRate: finite().positive(),
        cycle: z.enum(['expansion', 'peak', 'recession', 'trough']),
        cycleMonthsLeft: finite(),
        priceLevel: finite().positive().optional(),
      })
      .passthrough(),
    industries: z.record(
      z.object({
        id: z.enum(['it', 'auto', 'finance', 'bio', 'retail', 'energy', 'manufacturing', 'construction', 'media', 'logistics']),
        marketSize: finite().positive(),
        growthRate: finite(),
        demandIndex: finite(),
        avgPrice: finite().positive(),
      }).passthrough(),
    ),
    companies: z.array(CompanySchema).min(1),
    playerId: z.string().min(1),
    news: z.array(z.object({ id: z.string(), title: z.string(), day: finite() }).passthrough()).optional(),
    effects: z
      .array(
        z.object({
          id: z.string(),
          label: z.string(),
          daysLeft: finite(),
          demandMultiplier: finite(),
          costMultiplier: finite(),
          productionMultiplier: finite(),
          interestDelta: finite(),
        }).passthrough(),
      )
      .optional(),
    settings: z
      .object({
        autoSaveEnabled: z.boolean(),
        autoSaveEveryDays: finite(),
        notifications: z.boolean(),
        targetInventoryDays: finite(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export interface SaveDocument<W = WorldState> {
  slot: string;
  label: string;
  version: number;
  savedAt: string;
  meta: {
    companyName: string;
    day: number;
    cash: number;
    netWorth: number;
  };
  world: W;
}

export type ValidationResult = { ok: true; world: WorldState } | { ok: false; error: string };

export function validateSaveDocument(raw: unknown): ValidationResult {
  if (!raw || typeof raw !== 'object') return { ok: false, error: '세이브 데이터 형식이 올바르지 않습니다.' };
  const doc = raw as Partial<SaveDocument>;
  if (typeof doc.version === 'number' && doc.version > SAVE_VERSION) {
    return { ok: false, error: '이 세이브는 더 최신 버전의 게임에서 만들어졌습니다. 게임을 업데이트하세요.' };
  }
  const worldParsed = WorldSchema.safeParse(doc.world);
  if (!worldParsed.success) {
    const issue = worldParsed.error.issues[0];
    return { ok: false, error: `세이브 데이터가 손상되었습니다: ${issue?.path.join('.')} ${issue?.message}` };
  }
  const world = worldParsed.data as unknown as WorldState;
  const player = world.companies.find((company) => company.isPlayer && company.id === world.playerId);
  if (!player) return { ok: false, error: '플레이어 기업을 찾을 수 없어 세이브를 불러올 수 없습니다.' };
  if (world.companies.filter((company) => company.isPlayer).length !== 1) {
    return { ok: false, error: '플레이어 기업 데이터가 중복되었습니다.' };
  }
  world.saveVersion = SAVE_VERSION;
  for (const company of world.companies) {
    if (company.sharePrice < 0) company.sharePrice = 0;
    if (!Number.isFinite(company.tech)) company.tech = 20;
  }
  reconcileWorld(world);
  return { ok: true, world };
}

export function createSaveDocument(
  slot: string,
  world: WorldState,
  meta: SaveDocument['meta'],
  label: string,
): SaveDocument {
  return {
    slot,
    label,
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    meta,
    world,
  };
}
