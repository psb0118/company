import type { IndustryId } from '../types/game';
import { monthlyDividendOf } from './holdings';
import { formatDate } from './rng';

export interface MarketListing {
  ownerUid: string;
  ownerName: string;
  companyName: string;
  industry: IndustryId;
  logoGlyph: string;
  color: string;
  description: string;
  day: number;
  updatedAt: string;
  valuation: number;
  sharePrice: number;
  ipoDone: boolean;
  netAnnual: number;
  revenueAnnual: number;
  employees: number;
  products: string[];
  /** Stake offered to other players, in percent (10, 25 or 49). */
  stakePercent: number;
  stakeRemaining: number;
  askingPrice: number;
  forSale: boolean;
  /** Set while one buyer reserved the stake, so no other buyer can join. */
  pendingBuyerUid?: string | null;
}

export interface MarketOffer {
  buyerUid: string;
  buyerName: string;
  companyName: string;
  price: number;
  stakePercent: number;
  status: 'pending' | 'settled' | 'refused';
  createdAt: string;
}

export const STAKE_OPTIONS = [10, 25, 49] as const;
export type StakePercent = (typeof STAKE_OPTIONS)[number];

export function dividendPreview(listing: { netAnnual: number }, stakePercent: number): number {
  return monthlyDividendOf(listing.netAnnual, stakePercent);
}

export function listingSummary(listing: MarketListing): string {
  return `${listing.companyName} · ${formatDate(listing.day)} · ${listing.employees}명`;
}
