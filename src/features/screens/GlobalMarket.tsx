import { useCallback, useEffect, useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import { useGameStore, useWorld } from '../../store/gameStore';
import { useCurrentCompany } from '../../store/gameStore';
import { firebaseConfigured } from '../../services/firebase';
import { applyStakePurchase, holdingsOf, pendingPurchasesOf, refundStakePurchase, stakePriceOf } from '../../game/holdings';
import { runStakePurchase } from '../../game/stakePurchase';
import { INDUSTRIES } from '../../game/data/industries';
import { valuationOf } from '../../game/finance';
import { moneyShort } from '../../game/rng';
import { Badge, Button, ConfirmButton, Empty, InfoNote, KeyValue, Panel, Stat } from '../ui';
import type { MarketListing, MarketOffer, StakePercent } from '../../game/listing';
import { STAKE_OPTIONS, dividendPreview, listingSummary } from '../../game/listing';

export default function GlobalMarketPanel() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const user = useAuthStore((state) => state.user);
  const status = useAuthStore((state) => state.status);
  const error = useAuthStore((state) => state.error);
  const signingIn = useAuthStore((state) => state.signingIn);
  const signIn = useAuthStore((state) => state.signIn);
  const verify = useAuthStore((state) => state.verify);
  const act = useGameStore((state) => state.act);
  const showToast = useGameStore((state) => state.showToast);
  const [stake, setStake] = useState<StakePercent>(25);
  const [listings, setListings] = useState<MarketListing[]>([]);
  const [offers, setOffers] = useState<MarketOffer[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const holdings = holdingsOf(world);
  const pending = pendingPurchasesOf(world);
  const configured = firebaseConfigured();
  const signedIn = status === 'signed-in' && !!user;

  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setPanelError(null);
    try {
      const market = await import('../../services/globalMarket');
      const [nextListings, nextOffers] = await Promise.all([
        market.fetchMarketListings(user.uid),
        market.fetchIncomingOffers(user.uid),
      ]);
      setListings(nextListings);
      setOffers(nextOffers);
    } catch (reason) {
      setPanelError(reason instanceof Error ? reason.message : '글로벌 시장을 읽지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  /** Pays pending sales and refunds closed purchases. Safe to run many times. */
  const settleAndRefresh = useCallback(async () => {
    if (!user) return;
    const store = useGameStore.getState();
    const currentWorld = store.engine?.world;
    if (!currentWorld) return;
    try {
      const market = await import('../../services/globalMarket');
      const [sales, purchases] = await Promise.all([
        market.autoSettleSales(user.uid, currentWorld),
        market.reconcilePurchases(user.uid, currentWorld),
      ]);
      const messages: string[] = [];
      if (sales.settled > 0) messages.push(`지분 판매 대금 ${moneyShort(sales.total)}원을 자동 정산했습니다.`);
      if (purchases.refunded > 0) messages.push(`취소된 인수 ${purchases.refunded}건의 대금을 돌려받았습니다.`);
      if (purchases.completed > 0) messages.push(`정산 완료된 인수 ${purchases.completed}건을 확인했습니다.`);
      if (messages.length > 0) {
        useGameStore.setState((state) => ({ tick: state.tick + 1 }));
        const saved = await store.flushSave();
        showToast(saved ? messages.join(' ') : `${messages.join(' ')} 자동 저장에 실패했습니다. 직접 저장하세요.`, saved ? 'success' : 'error');
      }
      if (sales.error) setPanelError(sales.error);
    } catch (reason) {
      setPanelError(reason instanceof Error ? reason.message : '자동 정산에 실패했습니다.');
    }
    await refresh();
  }, [user, refresh, showToast]);

  useEffect(() => {
    if (configured) void verify();
  }, [configured, verify]);

  useEffect(() => {
    if (signedIn) void settleAndRefresh();
    else {
      setListings([]);
      setOffers([]);
    }
    // The effect runs when the session changes, not on every game tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, user?.uid]);

  async function publish() {
    if (!user) return;
    setBusy('publish');
    try {
      const market = await import('../../services/globalMarket');
      const result = await market.publishListing(world, { uid: user.uid, name: user.name }, stake);
      showToast(result.ok ? '내 기업 지분을 글로벌 시장에 공개했습니다.' : result.error ?? '공개하지 못했습니다.', result.ok ? 'success' : 'error');
      if (result.ok) await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function withdraw() {
    if (!user) return;
    setBusy('withdraw');
    try {
      const market = await import('../../services/globalMarket');
      const result = await market.withdrawListing(user.uid);
      showToast(result.ok ? '매물을 내렸습니다.' : result.error ?? '매물을 내리지 못했습니다.', result.ok ? 'info' : 'error');
      if (result.ok) await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function buy(listing: MarketListing) {
    if (!user) return;
    if (company.cash < listing.askingPrice) {
      showToast('인수 자금이 부족합니다.', 'error');
      return;
    }
    setBusy(listing.ownerUid);
    try {
      const market = await import('../../services/globalMarket');
      // The order (save first, offer second) lives in runStakePurchase and is
      // covered by tests/stakePurchase.test.ts.
      const outcome = await runStakePurchase(world, {
        apply: (current) =>
          applyStakePurchase(current, {
            ownerUid: listing.ownerUid,
            ownerName: listing.ownerName,
            companyName: listing.companyName,
            industry: listing.industry,
            logoGlyph: listing.logoGlyph,
            color: listing.color,
            stakePercent: listing.stakePercent,
            price: listing.askingPrice,
            monthlyDividend: dividendPreview(listing, listing.stakePercent),
          }),
        save: () => useGameStore.getState().flushSave(),
        createOffer: () => market.createStakeOffer(listing, { uid: user.uid, name: user.name }),
        refund: (current) => refundStakePurchase(current, listing.ownerUid),
      });
      useGameStore.setState((state) => ({ tick: state.tick + 1 }));

      if (outcome.status === 'rejected') {
        showToast(outcome.message, 'error');
        return;
      }
      if (outcome.status === 'not-saved') {
        showToast('내 세이브를 저장하지 못해 인수를 시작하지 않았습니다. 판매자에게 대금이 가지 않습니다.', 'error');
        return;
      }
      if (outcome.status === 'offer-failed') {
        showToast(
          `인수 대금은 저장했지만 판매자에게 제안을 보내지 못했습니다. 다음 접속 때 자동으로 환불됩니다. (${outcome.error ?? '네트워크 오류'})`,
          'error',
        );
        await refresh();
        return;
      }
      showToast('인수 대금을 냈습니다. 판매자가 접속하면 자동으로 정산되고, 그전에는 취소하고 환불받을 수 있습니다.', 'success');
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function cancelPurchase(sellerUid: string, name: string) {
    if (!user) return;
    setBusy(sellerUid);
    try {
      const market = await import('../../services/globalMarket');
      const result = await market.cancelStakeOffer(sellerUid, user.uid);
      if (!result.ok) {
        showToast(result.error ?? '취소하지 못했습니다. 이미 정산되었는지 새로고침하세요.', 'error');
        await refresh();
        return;
      }
      act((current) => refundStakePurchase(current, sellerUid));
      const saved = await useGameStore.getState().flushSave();
      showToast(
        saved ? `${name} 인수를 취소하고 대금을 돌려받았습니다.` : `${name} 인수를 취소했지만 자동 저장에 실패했습니다. 직접 저장하세요.`,
        saved ? 'info' : 'error',
      );
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  if (!configured) {
    return (
      <Panel title="글로벌 인수 시장" subtitle="다른 플레이어의 기업 지분을 사고팔 수 있습니다.">
        <InfoNote tone="warning">
          클라우드 설정이 없어 글로벌 시장이 꺼져 있습니다. `firebase-config.js`에 Firebase 값을 넣으면 켜집니다. 게임과 로컬
          저장은 그대로 동작합니다.
        </InfoNote>
      </Panel>
    );
  }

  const settled = offers.filter((offer) => offer.status === 'settled').slice(0, 3);

  return (
    <Panel
      title="글로벌 인수 시장"
      subtitle="Google로 로그인한 다른 플레이어의 기업 지분을 사고팔 수 있습니다."
      actions={
        <>
          <Badge tone={signedIn ? 'positive' : 'muted'}>{signedIn ? '연결됨' : '로그인 필요'}</Badge>
          {signedIn && (
            <Button size="sm" variant="ghost" disabled={loading} onClick={() => void settleAndRefresh()}>
              {loading ? '새로고침 중…' : '새로고침'}
            </Button>
          )}
        </>
      }
    >
      {!signedIn ? (
        <div className="space-y-3">
          <InfoNote>로그인하면 내 기업을 매물로 공개하고, 다른 플레이어의 기업 지분을 인수할 수 있습니다.</InfoNote>
          {error && <InfoNote tone="negative">{error}</InfoNote>}
          <Button disabled={signingIn} onClick={() => void signIn()}>
            <span className="font-bold text-[#4285F4]">G</span>
            {signingIn ? '로그인 중…' : 'Google로 로그인'}
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="내 지분 가치" value={`${moneyShort(holdings.reduce((total, item) => total + item.invested, 0))}원`} hint={`보유 ${holdings.length}곳`} />
            <Stat label="월 배당 수입" value={`${moneyShort(holdings.reduce((total, item) => total + item.monthlyDividend, 0))}원`} hint="10년간 지급" tone="accent" />
            <Stat label="내 기업가치" value={`${moneyShort(valuationOf(company, world))}원`} hint="지분 가격 기준" />
          </div>

          <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
            <div className="text-xs font-medium text-slate-200">내 기업 매물 공개</div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              공개한 지분은 다른 플레이어가 살 수 있습니다. 상대가 접속하는 순간 판매 대금이 자동으로 정산됩니다. 정산 전에는 구매자가
              취소하고 환불받을 수 있습니다.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {STAKE_OPTIONS.map((option) => (
                <button
                  key={option}
                  onClick={() => setStake(option)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] ${
                    stake === option ? 'border-cyan-400/50 bg-cyan-500/10 text-cyan-200' : 'border-white/10 text-slate-400'
                  }`}
                >
                  {option}%
                </button>
              ))}
              <span className="text-[11px] text-slate-500">예상 가격 {moneyShort(stakePriceOf(valuationOf(company, world), stake))}원</span>
              <div className="ml-auto flex gap-1">
                <Button size="sm" variant="secondary" disabled={busy === 'publish'} onClick={() => void publish()}>
                  {busy === 'publish' ? '공개 중…' : '공개 / 갱신'}
                </Button>
                <Button size="sm" variant="ghost" disabled={busy === 'withdraw'} onClick={() => void withdraw()}>
                  매물 내리기
                </Button>
              </div>
            </div>
          </div>

          {pending.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-200">인수 진행 중</div>
              {pending.map((item) => (
                <div key={item.sellerUid} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/20 bg-amber-500/[0.04] p-3">
                  <div>
                    <div className="text-xs font-medium text-slate-200">
                      {item.companyName} 지분 {item.stakePercent}%
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {moneyShort(item.price)}원 · 월 배당 {moneyShort(item.monthlyDividend)}원 · {item.sellerName}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="secondary" disabled={busy === item.sellerUid} onClick={() => void cancelPurchase(item.sellerUid, item.companyName)}>
                      {busy === item.sellerUid ? '취소 중…' : '취소·환불'}
                    </Button>
                  </div>
                </div>
              ))}
              <InfoNote tone="muted">
                판매자가 아직 접속하지 않아도 언제든 취소할 수 있습니다. 취소하면 대금이 돌아오고, 이미 받은 배당은 차감됩니다.
              </InfoNote>
            </div>
          )}

          {settled.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-200">최근 판매 정산</div>
              {settled.map((offer) => (
                <div key={offer.buyerUid} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/5 bg-white/[0.02] px-2.5 py-1.5 text-[11px]">
                  <span className="text-slate-300">
                    {offer.buyerName} · 지분 {offer.stakePercent}%
                  </span>
                  <span className="text-emerald-300">+{moneyShort(offer.price)}원 정산</span>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-200">다른 플레이어 기업</div>
            {loading && listings.length === 0 ? (
              <Empty title="글로벌 시장을 불러오는 중입니다" />
            ) : listings.length === 0 ? (
              <Empty title="공개된 매물이 없습니다" hint="로그인한 다른 플레이어가 자기 기업 지분을 공개하면 여기에 나타납니다." />
            ) : (
              <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                {listings.map((listing) => {
                  const affordable = company.cash >= listing.askingPrice;
                  const owned = holdings.some((holding) => holding.ownerUid === listing.ownerUid);
                  const reserved = listing.pendingBuyerUid ?? null;
                  const industryName = INDUSTRIES[listing.industry]?.name ?? listing.industry;
                  return (
                    <div key={listing.ownerUid} className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                            <span>{listing.logoGlyph}</span>
                            {listing.companyName}
                            <Badge tone="muted">{industryName}</Badge>
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500">{listingSummary(listing)}</div>
                          <div className="text-[10px] text-slate-600">{listing.ownerName}</div>
                        </div>
                        <div className="text-right">
                          <div className="tabular text-xs font-semibold text-slate-200">{moneyShort(listing.askingPrice)}원</div>
                          <div className="text-[10px] text-slate-600">지분 {listing.stakePercent}%</div>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1 text-[10px] text-slate-500">
                          <span className="rounded bg-white/5 px-1.5 py-0.5">기업가치 {moneyShort(listing.valuation)}원</span>
                          <span className="rounded bg-white/5 px-1.5 py-0.5">
                            월 배당 {moneyShort(dividendPreview(listing, listing.stakePercent))}원
                          </span>
                        </div>
                        {owned ? (
                          <Badge tone="positive">보유 중</Badge>
                        ) : reserved ? (
                          <Badge tone="warning">{reserved === user.uid ? '내 인수 진행 중' : '다른 구매자 인수 진행 중'}</Badge>
                        ) : (
                          <ConfirmButton
                            size="sm"
                            variant="primary"
                            confirmLabel={`${moneyShort(listing.askingPrice)}원 인수`}
                            disabled={!affordable || busy === listing.ownerUid}
                            onConfirm={() => void buy(listing)}
                          >
                            {affordable ? '지분 인수' : '자금 부족'}
                          </ConfirmButton>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {holdings.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-200">내 지분 포트폴리오</div>
              {holdings.map((holding) => (
                <div key={holding.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/5 bg-white/[0.02] px-2.5 py-1.5 text-[11px]">
                  <span className="text-slate-300">
                    {holding.logoGlyph} {holding.companyName} <span className="text-slate-500">{holding.stakePercent}%</span>
                  </span>
                  <span className="text-slate-500">
                    월 {moneyShort(holding.monthlyDividend)}원 · 남은 {holding.paymentsLeft}개월
                  </span>
                </div>
              ))}
            </div>
          )}

          {panelError && <InfoNote tone="negative">{panelError}</InfoNote>}
          <KeyValue label="공개 범위" value="기업 요약만 공개 · 세이브 데이터는 공개하지 않음" />
          <InfoNote tone="muted">
            판매자가 게임에 접속하거나 이 화면을 열면 대금이 자동으로 정산됩니다. 구매자는 정산 전까지 취소하고 환불받을 수 있습니다.
            매수한 지분의 배당은 매수 시점 실적을 기준으로 10년간 지급됩니다. 상대방의 세이브를 직접 바꾸지는 않습니다.
          </InfoNote>
        </div>
      )}
    </Panel>
  );
}
