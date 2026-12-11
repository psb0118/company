import type { FacilityType } from '../types/game';
import { FACILITIES } from './data/industries';

export function buildCostEstimate(type: FacilityType): number {
  return FACILITIES[type].baseCost;
}

export function buildDaysEstimate(type: FacilityType): number {
  return FACILITIES[type].buildDays;
}

export function upgradeCostEstimate(type: FacilityType, level: number): number {
  const def = FACILITIES[type];
  return Math.round(def.baseCost * def.upgradeCostFactor * level * 0.6);
}
