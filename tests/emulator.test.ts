import { beforeAll, describe, expect, it } from 'vitest';
import { connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import { connectFirestoreEmulator, doc, setDoc } from 'firebase/firestore';
import { firebaseServices, type FirebaseServices } from '../src/services/firebase';
import {
  autoSettleSales,
  cancelStakeOffer,
  claimOffer,
  createStakeOffer,
  fetchIncomingOffers,
  fetchMarketListings,
  fetchOffer,
  publishListing,
  reconcilePurchases,
} from '../src/services/globalMarket';
import { applyStakePurchase, pendingPurchasesOf, refundStakePurchase } from '../src/game/holdings';
import { runStakePurchase } from '../src/game/stakePurchase';
import { createNewGame } from '../src/game/founding';
import { dividendPreview, type MarketListing } from '../src/game/listing';
import type { WorldState } from '../src/types/game';

const RUN = process.env.FIREBASE_EMULATOR === '1';
const suite = RUN ? describe.sequential : describe.skip;

const PROJECT = 'demo-corporate';
const PASSWORD = 'emulator-test-1';

function newWorld(capital: number): WorldState {
  return createNewGame({
    companyName: '에뮬레이터 기업',
    ceoName: '테스트',
    logoGlyph: '🏢',
    color: '#38bdf8',
    hqCity: '서울',
    industry: 'it',
    initialCapital: capital,
    description: '에뮬레이터 테스트',
    strategy: 'growth',
    difficulty: 'normal',
  });
}

function purchaseFrom(listing: MarketListing) {
  return {
    ownerUid: listing.ownerUid,
    ownerName: listing.ownerName,
    companyName: listing.companyName,
    industry: listing.industry,
    logoGlyph: listing.logoGlyph,
    color: listing.color,
    stakePercent: listing.stakePercent,
    price: listing.askingPrice,
    monthlyDividend: dividendPreview(listing, listing.stakePercent),
  };
}

function player(world: WorldState) {
  const company = world.companies.find((item) => item.isPlayer);
  if (!company) throw new Error('플레이어 기업이 없습니다.');
  return company;
}

interface Account {
  uid: string;
  email: string;
  world: WorldState;
}

suite('stake market on the Firebase emulator', () => {
  let services: FirebaseServices;
  let buyer: Account;
  let buyer2: Account;
  const sellers: Account[] = [];

  async function as(account: Account) {
    if (services.auth.currentUser?.uid !== account.uid) {
      await signInWithEmailAndPassword(services.auth, account.email, PASSWORD);
    }
  }

  async function publish(account: Account): Promise<MarketListing> {
    await as(account);
    const result = await publishListing(account.world, { uid: account.uid, name: account.email }, 25);
    expect(result, result.error).toEqual({ ok: true });
    await as(buyer);
    const listing = (await fetchMarketListings(buyer.uid)).find((item) => item.ownerUid === account.uid);
    expect(listing, '판매 목록에 기업이 없습니다.').toBeDefined();
    if (!listing) throw new Error('listing missing');
    return listing;
  }

  beforeAll(async () => {
    (globalThis as unknown as { window?: unknown }).window = {
      CORPORATE_EMPIRE_FIREBASE_CONFIG: {
        apiKey: 'demo-key',
        authDomain: `${PROJECT}.firebaseapp.com`,
        projectId: PROJECT,
        storageBucket: `${PROJECT}.appspot.com`,
        messagingSenderId: '1',
        appId: '1:1:web:1',
      },
    };
    const created = await firebaseServices();
    if (!created) throw new Error('Firebase services were not created.');
    services = created;
    connectAuthEmulator(services.auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(services.db, '127.0.0.1', 8080);

    const stamp = Date.now();
    const makeAccount = async (name: string, capital: number): Promise<Account> => {
      const email = `${name}-${stamp}@example.com`;
      const credential = await createUserWithEmailAndPassword(services.auth, email, PASSWORD);
      return { uid: credential.user.uid, email, world: newWorld(capital) };
    };
    buyer = await makeAccount('buyer', 200_000_000_000);
    buyer2 = await makeAccount('buyer-two', 200_000_000_000);
    sellers.push(await makeAccount('seller-a', 50_000_000_000));
    sellers.push(await makeAccount('seller-b', 50_000_000_000));
    sellers.push(await makeAccount('seller-c', 50_000_000_000));
  }, 60_000);

  it('publishes a stake and records the buyer payment as a pending offer', async () => {
    const seller = sellers[0];
    const listing = await publish(seller);
    expect(listing.askingPrice).toBeGreaterThan(0);

    const before = player(buyer.world).cash;
    let offers = 0;
    const outcome = await runStakePurchase(buyer.world, {
      apply: (world) => applyStakePurchase(world, purchaseFrom(listing)),
      save: async () => true,
      createOffer: async () => {
        const result = await createStakeOffer(listing, { uid: buyer.uid, name: '구매자' });
        if (result.ok) offers += 1;
        return result;
      },
      refund: (world) => refundStakePurchase(world, seller.uid),
    });

    expect(outcome).toEqual({ status: 'completed' });
    expect(offers).toBe(1);
    expect(player(buyer.world).cash).toBe(before - listing.askingPrice);
    expect(pendingPurchasesOf(buyer.world)).toHaveLength(1);

    await as(seller);
    const incoming = await fetchIncomingOffers(seller.uid);
    expect(incoming.filter((offer) => offer.buyerUid === buyer.uid && offer.status === 'pending')).toHaveLength(1);
  }, 60_000);

  it('settles automatically when the seller connects and pays only once', async () => {
    const seller = sellers[0];
    const listing = (await as(buyer), (await fetchMarketListings(buyer.uid)).find((item) => item.ownerUid === seller.uid));
    expect(listing).toBeDefined();
    if (!listing) return;

    await as(seller);
    const before = player(seller.world).cash;
    const first = await autoSettleSales(seller.uid, seller.world);
    expect(first.settled).toBe(1);
    expect(first.total).toBe(listing.askingPrice);
    expect(player(seller.world).cash).toBe(before + listing.askingPrice);

    const again = await autoSettleSales(seller.uid, seller.world);
    expect(again.settled).toBe(0);
    expect(player(seller.world).cash).toBe(before + listing.askingPrice);

    const offers = await fetchIncomingOffers(seller.uid);
    expect(offers.some((offer) => offer.buyerUid === buyer.uid && offer.status === 'settled')).toBe(true);

    await as(buyer);
    const reconciled = await reconcilePurchases(buyer.uid, buyer.world);
    expect(reconciled).toEqual({ refunded: 0, refundTotal: 0, completed: 1 });
    expect(pendingPurchasesOf(buyer.world)).toHaveLength(0);

    // The sold listing cannot be bought by anyone else.
    await as(buyer2);
    expect((await createStakeOffer(listing, { uid: buyer2.uid, name: '구매자 2' })).ok).toBe(false);
  }, 60_000);

  it('refunds a buyer cancel', async () => {
    const seller = sellers[1];
    const listing = await publish(seller);
    const before = player(buyer.world).cash;

    const outcome = await runStakePurchase(buyer.world, {
      apply: (world) => applyStakePurchase(world, purchaseFrom(listing)),
      save: async () => true,
      createOffer: () => createStakeOffer(listing, { uid: buyer.uid, name: '구매자' }),
      refund: (world) => refundStakePurchase(world, seller.uid),
    });
    expect(outcome).toEqual({ status: 'completed' });
    expect(player(buyer.world).cash).toBe(before - listing.askingPrice);

    await as(buyer);
    expect(await cancelStakeOffer(seller.uid, buyer.uid)).toEqual({ ok: true });
    expect(await fetchOffer(seller.uid, buyer.uid)).toEqual({ ok: true, offer: null });

    const refund = refundStakePurchase(buyer.world, seller.uid);
    expect(refund.ok).toBe(true);
    expect(player(buyer.world).cash).toBe(before);
    expect(pendingPurchasesOf(buyer.world)).toHaveLength(0);
  }, 60_000);

  it('blocks a second buyer until the pending offer is settled or cancelled', async () => {
    const seller = sellers[2];
    const listing = await publish(seller);

    await as(buyer);
    expect((await createStakeOffer(listing, { uid: buyer.uid, name: '구매자 1' })).ok).toBe(true);

    // The same buyer on a second device must not create a second payment.
    expect((await createStakeOffer(listing, { uid: buyer.uid, name: '구매자 1' })).ok).toBe(false);

    // A republish while a buyer waits must not open a second slot.
    await as(seller);
    expect(await publishListing(seller.world, { uid: seller.uid, name: seller.email }, 25)).toEqual({ ok: true });

    await as(buyer2);
    const blocked = await createStakeOffer(listing, { uid: buyer2.uid, name: '구매자 2' });
    expect(blocked.ok).toBe(false);
    expect(blocked.error ?? '').toContain('인수');

    await as(seller);
    const incoming = await fetchIncomingOffers(seller.uid);
    expect(incoming.filter((offer) => offer.status === 'pending')).toHaveLength(1);

    await as(buyer);
    expect(await cancelStakeOffer(seller.uid, buyer.uid)).toEqual({ ok: true });

    await as(buyer2);
    const allowed = await createStakeOffer(listing, { uid: buyer2.uid, name: '구매자 2' });
    expect(allowed).toEqual({ ok: true });
    expect(await cancelStakeOffer(seller.uid, buyer2.uid)).toEqual({ ok: true });
  }, 60_000);

  it('refunds a saved purchase when its offer never reached the seller', async () => {
    const seller = sellers[2];
    const listing = await publish(seller);
    const before = player(buyer.world).cash;

    expect(applyStakePurchase(buyer.world, purchaseFrom(listing)).ok).toBe(true);
    expect(player(buyer.world).cash).toBe(before - listing.askingPrice);
    expect(await fetchOffer(seller.uid, buyer.uid)).toEqual({ ok: true, offer: null });

    await as(buyer);
    const result = await reconcilePurchases(buyer.uid, buyer.world);
    expect(result).toEqual({ refunded: 1, refundTotal: listing.askingPrice, completed: 0 });
    expect(player(buyer.world).cash).toBe(before);
    expect(pendingPurchasesOf(buyer.world)).toHaveLength(0);
  }, 60_000);

  it('blocks a buyer from settling or underpaying through the security rules', async () => {
    const seller = sellers[1];
    const listing = await publish(seller);
    await as(buyer);

    const created = await createStakeOffer(listing, { uid: buyer.uid, name: '구매자' });
    expect(created, created.error).toEqual({ ok: true });

    const offer = {
      buyerUid: buyer.uid,
      buyerName: '구매자',
      companyName: listing.companyName,
      price: listing.askingPrice,
      stakePercent: listing.stakePercent,
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    expect((await claimOffer(seller.uid, offer, 'settled')).ok).toBe(false);

    await expect(
      setDoc(doc(services.db, 'empires', seller.uid, 'offers', buyer.uid), { ...offer, price: 1 }),
    ).rejects.toThrow();

    await as(seller);
    await expect(
      setDoc(doc(services.db, 'empires', seller.uid, 'offers', buyer.uid), { ...offer, buyerUid: 'not-buyer' }),
    ).rejects.toThrow();
  }, 60_000);
});
