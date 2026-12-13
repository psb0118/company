import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, runTransaction, setDoc } from 'firebase/firestore';
import type { Company, WorldState } from '../types/game';
import { valuationOf } from '../game/finance';
import { applySaleSettlement, pendingPurchasesOf, refundStakePurchase, resolvePendingPurchase, stakePriceOf } from '../game/holdings';
import type { MarketListing, MarketOffer, StakePercent } from '../game/listing';
import { firebaseServices } from './firebase';
import { describeFirestoreError } from './firestoreError';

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
    industry: String(raw.industry ?? 'it') as MarketListing['industry'],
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

export interface OfferLookup {
  ok: boolean;
  /** null means the offer no longer exists (cancelled or deleted). */
  offer: MarketOffer | null;
}

export async function fetchOffer(sellerUid: string, buyerUid: string): Promise<OfferLookup> {
  const services = await firebaseServices();
  if (!services) return { ok: false, offer: null };
  try {
    const snapshot = await getDoc(doc(services.db, 'empires', sellerUid, 'offers', buyerUid));
    if (!snapshot.exists()) return { ok: true, offer: null };
    const raw = snapshot.data() as Partial<MarketOffer>;
    return {
      ok: true,
      offer: {
        buyerUid: String(raw.buyerUid ?? buyerUid),
        buyerName: String(raw.buyerName ?? 'Google 사용자'),
        companyName: String(raw.companyName ?? ''),
        price: Number(raw.price ?? 0),
        stakePercent: Number(raw.stakePercent ?? 0),
        status: raw.status === 'settled' || raw.status === 'refused' ? raw.status : 'pending',
        createdAt: String(raw.createdAt ?? new Date(0).toISOString()),
      },
    };
  } catch {
    return { ok: false, offer: null };
  }
}

/** The buyer cancels a pending offer. The rules only allow this while it is pending. */
export async function cancelStakeOffer(sellerUid: string, buyerUid: string): Promise<{ ok: boolean; error?: string }> {
  const services = await firebaseServices();
  if (!services) return { ok: false, error: '클라우드 설정이 없습니다.' };
  if (!services.auth.currentUser || services.auth.currentUser.uid !== buyerUid) {
    return { ok: false, error: '구매자 본인만 취소할 수 있습니다.' };
  }
  try {
    await deleteDoc(doc(services.db, 'empires', sellerUid, 'offers', buyerUid));
    return { ok: true };
  } catch (error) {
    return { ok: false, error: describeFirestoreError(error) };
  }
}

/**
 * Moves an offer from `pending` to `settled` or `refused` in one transaction.
 * Returns false when someone else already changed it, so money is not paid twice.
 */
export async function claimOffer(
  sellerUid: string,
  offer: MarketOffer,
  status: 'settled' | 'refused',
): Promise<{ ok: boolean; changed: boolean; error?: string }> {
  const services = await firebaseServices();
  if (!services) return { ok: false, changed: false, error: '클라우드 설정이 없습니다.' };
  if (!services.auth.currentUser || services.auth.currentUser.uid !== sellerUid) {
    return { ok: false, changed: false, error: '판매자 본인만 정산할 수 있습니다.' };
  }
  try {
    const changed = await runTransaction(services.db, async (transaction) => {
      const ref = doc(services.db, 'empires', sellerUid, 'offers', offer.buyerUid);
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists()) return false;
      if ((snapshot.data() as Partial<MarketOffer>).status !== 'pending') return false;
      transaction.update(ref, {
        status,
        [status === 'settled' ? 'settledAt' : 'refusedAt']: new Date().toISOString(),
      });
      return true;
    });
    return { ok: true, changed };
  } catch (error) {
    return { ok: false, changed: false, error: describeFirestoreError(error) };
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
        status: raw.status === 'settled' || raw.status === 'refused' ? raw.status : 'pending',
        createdAt: String(raw.createdAt ?? new Date(0).toISOString()),
      } satisfies MarketOffer;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function reduceRemainingStake(sellerUid: string): Promise<void> {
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

export interface SettleResult {
  settled: number;
  total: number;
  error?: string;
}

/**
 * Runs when the seller opens the game or the market panel. Every pending offer
 * is paid out automatically, so a buyer's money never waits for a manual click.
 */
export async function autoSettleSales(uid: string, world: WorldState): Promise<SettleResult> {
  const services = await firebaseServices();
  if (!services) return { settled: 0, total: 0, error: '클라우드 설정이 없습니다.' };
  // The saved session can take a moment to restore on a fresh page load.
  await services.auth.authStateReady();
  if (!services.auth.currentUser) return { settled: 0, total: 0, error: 'Google 로그인이 필요합니다.' };
  let settled = 0;
  let total = 0;
  try {
    const offers = await fetchIncomingOffers(uid);
    for (const offer of offers) {
      if (offer.status !== 'pending') continue;
      const claim = await claimOffer(uid, offer, 'settled');
      if (!claim.ok) return { settled, total, error: claim.error };
      if (!claim.changed) continue;
      const applied = applySaleSettlement(world, {
        buyerName: offer.buyerName,
        companyName: offer.companyName,
        price: offer.price,
        stakePercent: offer.stakePercent,
      });
      if (applied.ok) {
        settled += 1;
        total += offer.price;
      }
      await reduceRemainingStake(uid);
    }
    return { settled, total };
  } catch (error) {
    return { settled, total, error: describeFirestoreError(error) };
  }
}

export interface ReconcileResult {
  refunded: number;
  refundTotal: number;
  completed: number;
}

/**
 * Runs for the buyer. Refused or deleted offers are refunded automatically, and
 * settled offers clear their pending marker.
 */
export async function reconcilePurchases(uid: string, world: WorldState): Promise<ReconcileResult> {
  const services = await firebaseServices();
  if (!services) return { refunded: 0, refundTotal: 0, completed: 0 };
  let refunded = 0;
  let refundTotal = 0;
  let completed = 0;
  for (const pending of pendingPurchasesOf(world)) {
    const lookup = await fetchOffer(pending.sellerUid, uid);
    // A read error must not refund a live offer.
    if (!lookup.ok) continue;
    const offer = lookup.offer;
    if (offer && offer.status === 'pending') continue;
    if (offer && offer.status === 'settled') {
      resolvePendingPurchase(world, pending.sellerUid);
      completed += 1;
      continue;
    }
    const result = refundStakePurchase(world, pending.sellerUid);
    if (result.ok) {
      refunded += 1;
      refundTotal += pending.price;
    }
  }
  return { refunded, refundTotal, completed };
}
