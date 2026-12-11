import type { ActiveEffect, CyclePhase, IndustryId } from '../types/game';
import type { WorldState } from '../types/game';

let idCounter = 0;

export function makeId(prefix: string): string {
  idCounter = (idCounter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Advances the world's stored RNG state so simulations are reproducible. */
export function rand(world: WorldState): number {
  let t = (world.rngState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  world.rngState = t | 0;
  return value;
}

export function randRange(world: WorldState, min: number, max: number): number {
  return min + rand(world) * (max - min);
}

export function randInt(world: WorldState, min: number, maxInclusive: number): number {
  return Math.floor(randRange(world, min, maxInclusive + 1));
}

export function pick<T>(world: WorldState, items: readonly T[]): T {
  return items[Math.min(items.length - 1, Math.floor(rand(world) * items.length))];
}

export function chance(world: WorldState, probability: number): boolean {
  return rand(world) < probability;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function safeNumber(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function phaseDemandModifier(phase: CyclePhase): number {
  switch (phase) {
    case 'expansion':
      return 1.08;
    case 'peak':
      return 1.12;
    case 'recession':
      return 0.82;
    case 'trough':
      return 0.72;
  }
}

export function industryDemandModifier(industry: IndustryId, world: WorldState): number {
  let modifier = phaseDemandModifier(world.economy.cycle) * (0.75 + world.economy.consumerConfidence / 200);
  const state = world.industries[industry];
  modifier *= 1 + state.growthRate * 0.8;
  for (const effect of world.effects) {
    if (effect.companyId || effect.industry) continue;
    modifier *= effect.demandMultiplier;
  }
  return clamp(modifier, 0.45, 1.9);
}

export function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function daysInMonth(monthIndex: number): number {
  return 30;
}

export function moneyShort(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000_000) return `${sign}${(abs / 1_000_000_000_000).toFixed(2)}조`;
  if (abs >= 100_000_000) return `${sign}${(abs / 100_000_000).toFixed(1)}억`;
  if (abs >= 10_000) return `${sign}${Math.round(abs / 10_000).toLocaleString('ko-KR')}만`;
  return `${sign}${Math.round(abs).toLocaleString('ko-KR')}`;
}

export function formatWon(value: number): string {
  return `${Math.round(value).toLocaleString('ko-KR')}원`;
}

export function formatPercent(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('ko-KR');
}

export function monthLabel(day: number): string {
  const date = gameDate(day);
  return `${date.getUTCFullYear()}년 ${date.getUTCMonth() + 1}월`;
}

export function gameDate(day: number): Date {
  const base = Date.UTC(2026, 0, 1);
  return new Date(base + Math.max(0, Math.floor(day)) * 86_400_000);
}

export function formatDate(day: number): string {
  const date = gameDate(day);
  return `${date.getUTCFullYear()}.${String(date.getUTCMonth() + 1).padStart(2, '0')}.${String(date.getUTCDate()).padStart(2, '0')}`;
}

export function effectSum(world: WorldState, key: keyof ActiveEffect): number {
  let total = 0;
  for (const effect of world.effects) {
    const value = effect[key];
    if (typeof value === 'number') total += value;
  }
  return total;
}

export function effectProduct(world: WorldState, key: 'demandMultiplier' | 'costMultiplier'): number {
  let product = 1;
  for (const effect of world.effects) {
    product *= effect[key];
  }
  return product;
}
