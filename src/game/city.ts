import type { Company, Facility, FacilityType, WorldState } from '../types/game';
import { FACILITIES } from './data/industries';
import { MAX_FACILITY_LEVEL } from './constants';
import { addCash } from './finance';
import { addNews } from './news';
import { makeId } from './rng';

const GRID_MIN = -32;
const GRID_MAX = 32;
const GRID_STEP = 8;
const MAX_GRID_RING = 5;
const MAX_FACILITIES_PER_COMPANY = 24;
const MAX_PER_TYPE: Record<FacilityType, number> = {
  hq: 1,
  factory: 6,
  lab: 4,
  logistics: 4,
  office: 4,
  branch: 3,
};

export function facilitiesOf(company: Company, type: FacilityType): Facility[] {
  return company.facilities.filter((facility) => facility.type === type);
}

export function builtFacilities(company: Company): Facility[] {
  return company.facilities.filter((facility) => facility.constructionDaysLeft === 0);
}

export function allocatePosition(world: WorldState): { x: number; z: number } {
  const used = new Set<string>();
  for (const company of world.companies) {
    for (const facility of company.facilities) {
      used.add(`${Math.round(facility.x)}:${Math.round(facility.z)}`);
    }
  }
  // Preserve the original 9x9 layout first, then fill outward in non-overlapping rings.
  for (let ring = 0; ring <= MAX_GRID_RING; ring += 1) {
    const min = GRID_MIN - ring * GRID_STEP;
    const max = GRID_MAX + ring * GRID_STEP;
    const previousMin = min + GRID_STEP;
    const previousMax = max - GRID_STEP;
    for (let x = min; x <= max; x += GRID_STEP) {
      for (let z = min; z <= max; z += GRID_STEP) {
        if (
          ring > 0 &&
          x >= previousMin &&
          x <= previousMax &&
          z >= previousMin &&
          z <= previousMax
        ) continue;
        if (!used.has(`${x}:${z}`)) return { x, z };
      }
    }
  }
  throw new Error('도시 건물 배치 공간이 가득 찼습니다.');
}

export function facilityBuildCost(type: FacilityType, level = 1): number {
  const def = FACILITIES[type];
  return Math.round(def.baseCost * (1 + (level - 1) * def.upgradeCostFactor));
}

export function buildFacility(company: Company, type: FacilityType, world: WorldState): { ok: boolean; message: string } {
  if (company.bankrupt) return { ok: false, message: '파산한 기업은 시설을 건설할 수 없습니다.' };
  if (company.facilities.length >= MAX_FACILITIES_PER_COMPANY) {
    return { ok: false, message: `시설은 최대 ${MAX_FACILITIES_PER_COMPANY}개까지 보유할 수 있습니다.` };
  }
  if (type === 'hq' && facilitiesOf(company, 'hq').length >= 1) {
    return { ok: false, message: '본사는 한 곳만 보유할 수 있습니다. 본사는 확장만 가능합니다.' };
  }
  if (facilitiesOf(company, type).length >= MAX_PER_TYPE[type]) {
    return { ok: false, message: `${FACILITIES[type].name}은(는) 최대 ${MAX_PER_TYPE[type]}개까지 건설할 수 있습니다.` };
  }
  const cost = facilityBuildCost(type);
  if (company.cash < cost) {
    return { ok: false, message: `자금이 부족합니다. 필요 자금: ${(cost / 1e8).toFixed(1)}억원` };
  }
  const def = FACILITIES[type];
  const position = allocatePosition(world);
  company.facilities.push({
    id: makeId('fac'),
    type,
    name: `${def.name} ${facilitiesOf(company, type).length + 1}`,
    level: 1,
    constructionDaysLeft: def.buildDays,
    builtDay: world.clock.day,
    x: position.x,
    z: position.z,
  });
  addCash(company, -cost, 'capex', `${def.name} 건설`, world.clock.day);
  if (company.isPlayer) {
    addNews(world, 'company', `${company.name}, ${def.name} 착공`, `${def.buildDays}일 후 준공 예정입니다. 투자액 ${(cost / 1e8).toFixed(1)}억원.`, 2);
  }
  return { ok: true, message: `${def.name} 건설을 시작했습니다. (${def.buildDays}일 소요)` };
}

export function upgradeFacility(company: Company, facilityId: string, world: WorldState): { ok: boolean; message: string } {
  const facility = company.facilities.find((item) => item.id === facilityId);
  if (!facility) return { ok: false, message: '시설을 찾을 수 없습니다.' };
  if (facility.constructionDaysLeft > 0) return { ok: false, message: '이미 공사 중입니다.' };
  if (facility.level >= MAX_FACILITY_LEVEL) return { ok: false, message: '최대 레벨입니다.' };
  const def = FACILITIES[facility.type];
  const cost = Math.round(def.baseCost * def.upgradeCostFactor * facility.level * 0.6);
  if (company.cash < cost) return { ok: false, message: `자금이 부족합니다. 필요 자금: ${(cost / 1e8).toFixed(1)}억원` };
  addCash(company, -cost, 'capex', `${facility.name} 확장`, world.clock.day);
  facility.level += 1;
  facility.constructionDaysLeft = Math.round(def.buildDays * 0.45);
  if (company.isPlayer) {
    addNews(world, 'company', `${company.name}, ${facility.name} 확장 공사`, `${facility.constructionDaysLeft}일 후 완공됩니다.`, 1);
  }
  return { ok: true, message: `${facility.name} 확장 공사를 시작했습니다.` };
}

export function sellFacility(company: Company, facilityId: string, world: WorldState): { ok: boolean; message: string } {
  const facility = company.facilities.find((item) => item.id === facilityId);
  if (!facility) return { ok: false, message: '시설을 찾을 수 없습니다.' };
  if (facility.type === 'hq') return { ok: false, message: '본사는 매각할 수 없습니다.' };
  if (facility.constructionDaysLeft > 0) return { ok: false, message: '공사 중인 시설은 매각할 수 없습니다.' };
  const refund = Math.round(facilityBuildCost(facility.type, facility.level) * 0.55);
  company.facilities = company.facilities.filter((item) => item.id !== facilityId);
  addCash(company, refund, 'sale-asset', `${facility.name} 매각`, world.clock.day);
  return { ok: true, message: `${facility.name}을(를) 매각했습니다. (${(refund / 1e8).toFixed(1)}억원 회수)` };
}

export function progressConstruction(company: Company, world: WorldState): void {
  for (const facility of company.facilities) {
    if (facility.constructionDaysLeft <= 0) continue;
    facility.constructionDaysLeft -= 1;
    if (facility.constructionDaysLeft === 0) {
      if (company.isPlayer) {
        addNews(world, 'company', `${company.name}, ${facility.name} 준공`, `${FACILITIES[facility.type].name} Lv.${facility.level} 시설이 가동을 시작했습니다.`, 1);
      }
    }
  }
}

export function cityDevelopmentIndex(world: WorldState): number {
  let score = 0;
  for (const company of world.companies) {
    for (const facility of company.facilities) {
      if (facility.constructionDaysLeft > 0) continue;
      const weight: Record<FacilityType, number> = {
        hq: 4,
        factory: 3,
        lab: 3,
        logistics: 2,
        office: 1,
        branch: 4,
      };
      score += facility.level * weight[facility.type];
    }
  }
  return score;
}

export function facilityCounts(world: WorldState): Record<FacilityType, number> {
  const counts: Record<FacilityType, number> = { hq: 0, factory: 0, lab: 0, logistics: 0, office: 0, branch: 0 };
  for (const company of world.companies) {
    for (const facility of company.facilities) counts[facility.type] += 1;
  }
  return counts;
}
