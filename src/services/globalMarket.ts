import { collection, doc, getDocs, limit, query, setDoc, updateDoc } from 'firebase/firestore';
import type { Company, IndustryId, WorldState } from '../types/game';
import { valuationOf } from '../game/finance';
import { monthlyDividendOf, stakePriceOf } from '../game/holdings';

export { stakePriceOf };
import { formatDate } from '../game/rng';
import { firebaseServices } from './firebase';
import { describeFirestoreError } from './cloudSaves';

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
}

export interface MarketOffer {
  buyerUid: string;
  buyerName: string;
  companyName: string;
  price: number;
  stakePercent: number;
  status: 'pending' | 'settled';
  createdAt: string;
}

export const STAKE_OPTIONS = [10, 25, 49] as const;
export type StakePercent = (typeof STAKE_OPTIONS)[number];

function annualFigures(company: Company, world: WorldState): { netAnnual: number; revenueAnnual: number } {
  const recent = company.monthly.slice(-12);
  if (recent.length === 0) {
    return {
      netAnnual: company.lastMonthlyNetIncome * 12,
      revenueAnnual: company.lastMonthlyRevenue * 12,
    };
  }
  return {
    netAnnual: recent.reduce((total, record) => total + record.netIncome, 0),
    revenueAnnual: recent.reduce((total, record) => total + record.revenue, 0),
  };
}

export function buildListing(world: WorldState, user: { uid: string; name: string }, stakePercent: StakePercent): MarketListing | null {
  const company = world.companies.find((item) => item.isPlayer);
  if (!company) return null;
  const valuation = valuationOf(company, world);
  const { netAnnual, revenueAnnual } = annualFigures(company, world);
  return {
    ownerUid: user.uid,
    ownerName: user.name,
    companyName: company.name,
    industry: company.industry,
    logoGlyph: company.logoGlyph,
    color: company.color,
    description: company.description,
    day: world.clock.day,
    updatedAt: new Date().toISOString(),
    valuation: Math.round(valuation),
    sharePrice: Math.round(company.sharePrice),
    ipoDone: company.ipoDone,
    netAnnual: Math.round(netAnnual),
    revenueAnnual: Math.round(revenueAnnual),
    employees: company.employees.length,
    products: company.products
      .filter((product) => product.status === 'active')
      .slice(0, 6)
      .map((product) => product.name),
    stakePercent,
    stakeRemaining: stakePercent,
    askingPrice: stakePriceOf(valuation, stakePercent),
    forSale: stakePercent > 0,
  };
}

export function dividendPreview(listing: { netAnnual: number }, stakePercent: number): number {
  return monthlyDividendOf(listing.netAnnual, stakePercent);
}

/** Publishes or refreshes my company on the public market. */
export async function publishListing(
  world: WorldState,
  user: { uid: string; name: string },
  stakePercent: StakePercent,
): Promise<{ ok: boolean; error?: string }> {
  const services = await firebaseServices();
  if (!services) return { ok: false, error: '클라우드 설정이 없습니다.' };
  if (!services.auth.currentUser) return { ok: false, error: 'Google 로그인이 필요합니다.' };
  const listing = buildListing(world, user, stakePercent);
  if (!listing) return { ok: false, error: '공개할 기업이 없습니다.' };
  try {
    await setDoc(doc(services.db, 'empires', user.uid), listing);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: describeFirestoreError(error) };
  }
}

/** Takes my company off the market but keeps the public profile. */
export async function withdrawListing(uid: string): Promise<{ ok: boolean; error?: string }> {
  const services = await firebaseServices();
  if (!services) return { ok: false, error: '클라우드 설정이 없습니다.' };
  if (!services.auth.currentUser) return { ok: false, error: 'Google 로그인이 필요합니다.' };
  try {
    await setDoc(
      doc(services.db, 'empires', uid),
      { forSale: false, stakeRemaining: 0, updatedAt: new Date().toISOString() },
      { merge: true },
    );
    return { ok: true };
  } catch (error) {
    return { ok: false, error: describeFirestoreError(error) };
  }
}

function toListing(id: string, raw: Record<string, unknown>): MarketListing {
  return {
    ownerUid: String(raw.ownerUid ?? id),
    ownerName: String(raw.ownerName ?? '알 수 없음'),
    companyName: String(raw.companyName ?? '이름 없는 기업'),
    industry: String(raw.industry ?? 'it') as IndustryId,
    logoGlyph: String(raw.logoGlyph ?? '🏢'),
    color: String(raw.color ?? '#38bdf8'),
    description: String(raw.description ?? ''),
    day: Number(raw.day ?? 0),
    updatedAt: String(raw.updatedAt ?? new Date(0).toISOString()),
    valuation: Number(raw.valuation ?? 0),
    sharePrice: Number(raw.sharePrice ?? 0),
    ipoDone: Boolean(raw.ipoDone),
    netAnnual: Number(raw.netAnnual ?? 0),
    revenueAnnual: Number(raw.revenueAnnual ?? 0),
    employees: Number(raw.employees ?? 0),
    products: Array.isArray(raw.products) ? raw.products.map((item) => String(item)).slice(0, 6) : [],
    stakePercent: Number(raw.stakePercent ?? 0),
    stakeRemaining: Number(raw.stakeRemaining ?? 0),
    askingPrice: Number(raw.askingPrice ?? 0),
    forSale: Boolean(raw.forSale),
  };
}

/** Public listings from other players. */
export async function fetchMarketListings(myUid: string): Promise<MarketListing[]> {
  const services = await firebaseServices();
  if (!services) return [];
  const snapshot = await getDocs(query(collection(services.db, 'empires'), limit(60)));
  return snapshot.docs
    .map((entry) => toListing(entry.id, entry.data() as Record<string, unknown>))
    .filter((listing) => listing.ownerUid !== myUid && listing.forSale && listing.stakeRemaining > 0 && listing.askingPrice > 0)
    .sort((a, b) => b.valuation - a.valuation);
}

export async function createStakeOffer(
  listing: MarketListing,
  buyer: { uid: string; name: string },
): Promise<{ ok: boolean; error?: string }> {
  const services = await firebaseServices();
  if (!services) return { ok: false, error: '클라우드 설정이 없습니다.' };
  if (!services.auth.currentUser) return { ok: false, error: 'Google 로그인이 필요합니다.' };
  if (listing.ownerUid === buyer.uid) return { ok: false, error: '내 기업은 인수할 수 없습니다.' };
  if (listing.stakeRemaining < listing.stakePercent) return { ok: false, error: '이미 판매된 지분입니다.' };
  const offer: MarketOffer = {
    buyerUid: buyer.uid,
    buyerName: buyer.name,
    companyName: listing.companyName,
    price: listing.askingPrice,
    stakePercent: listing.stakePercent,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(services.db, 'empires', listing.ownerUid, 'offers', buyer.uid), offer);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: describeFirestoreError(error) };
  }
}

/** Offers made by other players on my company. */
export async function fetchIncomingOffers(uid: string): Promise<MarketOffer[]> {
  const services = await firebaseServices();
  if (!services) return [];
  const snapshot = await getDocs(collection(services.db, 'empires', uid, 'offers'));
  return snapshot.docs
    .map((entry) => {
      const raw = entry.data() as Partial<MarketOffer>;
      return {
        buyerUid: String(raw.buyerUid ?? entry.id),
        buyerName: String(raw.buyerName ?? 'Google 사용자'),
        companyName: String(raw.companyName ?? ''),
        price: Number(raw.price ?? 0),
        stakePercent: Number(raw.stakePercent ?? 0),
        status: raw.status === 'settled' ? 'settled' : 'pending',
        createdAt: String(raw.createdAt ?? new Date(0).toISOString()),
      } satisfies MarketOffer;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Marks the offer as settled before the money is credited. A settled offer
 * cannot be settled again, so double payment is not possible.
 */
export async function markOfferSettled(sellerUid: string, offer: MarketOffer): Promise<{ ok: boolean; error?: string }> {
  const services = await firebaseServices();
  if (!services) return { ok: false, error: '클라우드 설정이 없습니다.' };
  if (!services.auth.currentUser || services.auth.currentUser.uid !== sellerUid) {
    return { ok: false, error: '판매자 본인만 정산할 수 있습니다.' };
  }
  try {
    await updateDoc(doc(services.db, 'empires', sellerUid, 'offers', offer.buyerUid), {
      status: 'settled',
      settledAt: new Date().toISOString(),
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: describeFirestoreError(error) };
  }
}

export async function reduceRemainingStake(sellerUid: string, soldPercent: number): Promise<void> {
  const services = await firebaseServices();
  if (!services) return;
  try {
    await setDoc(
      doc(services.db, 'empires', sellerUid),
      { stakeRemaining: 0, forSale: false, updatedAt: new Date().toISOString() },
      { merge: true },
    );
  } catch {
    // The listing can be refreshed by the seller from the panel.
  }
}

export function listingSummary(listing: MarketListing): string {
  return `${listing.companyName} · ${formatDate(listing.day)} · ${listing.employees}명`;
}
