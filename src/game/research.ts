import type { Company, Product, ResearchType, WorldState } from '../types/game';
import { RESEARCH_DEFS, INDUSTRIES } from './data/industries';
import { departmentEffect } from './employees';
import { clamp, makeId, rand, randRange } from './rng';
import { builtLevels } from './production';
import { addNews } from './news';
import { addCash, productUnitCost } from './finance';
import { currentReferencePrice } from './economy';

export function researchSlots(company: Company): number {
  const labs = builtLevels(company, 'lab');
  const rnd = departmentEffect(company, 'rnd');
  return clamp(1 + Math.floor(labs / 2) + (rnd > 0.85 ? 1 : 0), 1, 6);
}

export function activeResearch(company: Company) {
  return company.research.filter((project) => !project.completed);
}

export function researchSpeed(company: Company): number {
  const labs = builtLevels(company, 'lab');
  const rnd = departmentEffect(company, 'rnd');
  return clamp(0.55 + rnd * 0.9 + labs * 0.06, 0.4, 2.4);
}

export function progressResearch(company: Company, world: WorldState): void {
  if (company.bankrupt) return;
  const speed = researchSpeed(company);
  for (const project of company.research) {
    if (project.completed) continue;
    project.progressDays += speed;
    if (project.progressDays >= project.durationDays) {
      project.completed = true;
      completeResearch(company, project.type, world, project);
    }
  }
  if (company.research.length > 40) {
    const active = company.research.filter((project) => !project.completed);
    const done = company.research.filter((project) => project.completed).slice(-20);
    company.research = [...done, ...active];
  }
}

function completeResearch(company: Company, type: ResearchType, world: WorldState, project: { productName: string; targetIndustry: string }): void {
  const qualityRoll = randRange(world, 0.85, 1.2);
  switch (type) {
    case 'product': {
      const industry = (project.targetIndustry as Product['industry']) ?? company.industry;
      const def = INDUSTRIES[industry];
      const quality = clamp(44 + company.tech * 0.28 + randRange(world, 0, 10), 30, 92);
      const newProduct = createProduct(company, world, {
        name: project.productName,
        industry,
        quality,
        price: Math.round(currentReferencePrice(world, industry) * randRange(world, 0.95, 1.12)),
        techLevel: clamp(company.tech * 0.85 + 10, 10, 95),
      });
      company.products.push(newProduct);
      addNews(world, 'company', `${company.name}, 신제품 '${newProduct.name}' 출시`, `${company.name}이(가) ${def.name} 시장에 신제품을 출시했습니다.`, company.isPlayer ? 3 : 1);
      break;
    }
    case 'process': {
      company.tech = clamp(company.tech + 3.5 * qualityRoll, 0, 100);
      addNews(world, 'company', `${company.name}, 생산 기술 개선 완료`, '공정 효율이 향상되어 생산 능력이 증가했습니다.', company.isPlayer ? 2 : 1);
      break;
    }
    case 'quality': {
      for (const product of company.products) {
        product.quality = clamp(product.quality + 4 * qualityRoll, 0, 100);
        product.techLevel = clamp(product.techLevel + 1.5, 0, 100);
      }
      company.tech = clamp(company.tech + 1.5, 0, 100);
      addNews(world, 'company', `${company.name}, 품질 개선 프로젝트 완료`, '전 제품의 품질 지수가 상승했습니다.', company.isPlayer ? 2 : 1);
      break;
    }
    case 'cost': {
      company.costReduction = clamp(company.costReduction + 0.025 * qualityRoll, 0, 0.38);
      company.tech = clamp(company.tech + 1, 0, 100);
      addNews(world, 'company', `${company.name}, 원가 절감 달성`, '생산 원가가 낮아져 수익성이 개선됩니다.', company.isPlayer ? 2 : 1);
      break;
    }
    case 'patent': {
      company.patents += 1;
      company.tech = clamp(company.tech + 2, 0, 100);
      company.brand = clamp(company.brand + 1.2, 0, 100);
      addNews(world, 'company', `${company.name}, 신규 특허 등록`, '특허 포트폴리오가 강화되었습니다.', company.isPlayer ? 2 : 1);
      break;
    }
    case 'innovation': {
      company.tech = clamp(company.tech + 6.5 * qualityRoll, 0, 100);
      company.brand = clamp(company.brand + 1.5, 0, 100);
      for (const product of company.products) product.techLevel = clamp(product.techLevel + 2.5, 0, 100);
      addNews(world, 'company', `${company.name}, 기술 혁신 성과 발표`, '핵심 기술 수준이 크게 향상되었습니다.', company.isPlayer ? 3 : 1);
      break;
    }
    default:
      break;
  }
}

export interface NewProductInput {
  name: string;
  industry: Product['industry'];
  quality: number;
  price: number;
  techLevel: number;
}

export function createProduct(company: Company, world: WorldState, input: NewProductInput): Product {
  const def = INDUSTRIES[input.industry];
  const baseCost = def.referencePrice * def.unitCostRatio;
  return {
    id: makeId('prod'),
    name: input.name,
    industry: input.industry,
    price: input.price,
    baseCost,
    quality: clamp(input.quality, 5, 99),
    techLevel: clamp(input.techLevel, 5, 99),
    brand: clamp(company.brand, 2, 99),
    inventoryUnits: 0,
    productionUnits: 0,
    soldUnits: 0,
    lostUnits: 0,
    revenueTotal: 0,
    costTotal: 0,
    launchedDay: world.clock.day,
    status: 'active',
    productionShare: 1,
    researchQualityBonus: 0,
    dailyDemand: 0,
    marketShare: 0,
    relativeShare: 0,
  };
}

export function startResearch(
  company: Company,
  type: ResearchType,
  world: WorldState,
  options: { productName?: string; targetIndustry?: Product['industry']; budget?: number; duration?: number },
): { ok: boolean; message: string; projectId?: string } {
  if (activeResearch(company).length >= researchSlots(company)) {
    return { ok: false, message: '사용 가능한 연구 슬롯이 없습니다. 연구소를 확장하세요.' };
  }
  const def = RESEARCH_DEFS[type];
  const budget = options.budget ?? def.costMonthly;
  if (budget < def.costMonthly * 0.5) {
    return { ok: false, message: `최소 월 ${(def.costMonthly * 0.5 / 1e8).toFixed(1)}억원의 예산이 필요합니다.` };
  }
  if (company.cash < budget) {
    return { ok: false, message: '현금이 부족합니다. 첫 달 연구비를 지불할 수 없습니다.' };
  }
  const project = {
    id: makeId('rnd'),
    type,
    name: options.productName ? `${def.name} - ${options.productName}` : def.name,
    budgetMonthly: budget,
    durationDays: options.duration ?? def.durationDays,
    progressDays: 0,
    qualityTarget: 50,
    startDay: world.clock.day,
    targetIndustry: options.targetIndustry ?? company.industry,
    productName: options.productName ?? `${def.name} ${company.products.length + 1}세대`,
    completed: false,
  };
  company.research.push(project);
  return { ok: true, message: `${def.name} 프로젝트를 시작했습니다.`, projectId: project.id };
}

export function cancelResearch(company: Company, projectId: string): { ok: boolean; message: string } {
  const project = company.research.find((item) => item.id === projectId && !item.completed);
  if (!project) return { ok: false, message: '진행 중인 연구를 찾을 수 없습니다.' };
  project.completed = true;
  project.progressDays = project.durationDays;
  company.research = company.research.filter((item) => item.id !== projectId);
  return { ok: true, message: '연구 프로젝트를 중단했습니다.' };
}

export function researchCostPerDay(project: { budgetMonthly: number }): number {
  return project.budgetMonthly / 30;
}

export function estimateProjectCost(project: { budgetMonthly: number; durationDays: number; progressDays: number }): number {
  return (project.budgetMonthly / 30) * Math.max(0, project.durationDays - project.progressDays);
}

export function applyProductCosts(company: Company, product: Product, world: WorldState): number {
  return productUnitCost(company, product, world) * product.inventoryUnits;
}

export function accelerateResearch(company: Company, projectId: string, world: WorldState): { ok: boolean; message: string } {
  const project = company.research.find((item) => item.id === projectId && !item.completed);
  if (!project) return { ok: false, message: '진행 중인 연구를 찾을 수 없습니다.' };
  const remaining = Math.max(0, project.durationDays - project.progressDays);
  const cost = Math.round(remaining * 120_000_000);
  if (company.cash < cost) return { ok: false, message: '추가 투자 비용이 부족합니다.' };
  addCash(company, -cost, 'rnd', '연구 가속 투자', world.clock.day);
  project.progressDays += remaining * 0.35;
  return { ok: true, message: '연구 속도를 높였습니다. (진행도 +35%)' };
}

export function researchProgressRatio(project: { progressDays: number; durationDays: number }): number {
  return clamp(project.progressDays / Math.max(1, project.durationDays), 0, 1);
}

/** Reconciles a saved product to the current schema. */
export function productDefaults(product: Product): Product {
  return {
    ...product,
    dailyDemand: product.dailyDemand ?? 0,
    marketShare: product.marketShare ?? 0,
    relativeShare: product.relativeShare ?? 0,
  };
}

export function randomResearchType(world: WorldState): ResearchType {
  const types: ResearchType[] = ['product', 'process', 'quality', 'cost', 'patent', 'innovation'];
  return types[Math.floor(rand(world) * types.length)];
}
