import { useMemo, useState } from 'react';
import type { IndustryId, TransactionCategory } from '../../types/game';
import { useCurrentCompany, useGameStore, useWorld } from '../../store/gameStore';
import { INDUSTRIES } from '../../game/data/industries';
import { INDUSTRY_IDS } from '../../game/constants';
import {
  acceptInvestment,
  acquireAction,
  acquisitionEstimate,
  dividendAction,
  ipoAction,
  issueSharesAction,
  loanAction,
  repayLoanAction,
} from '../../game/actions';
import {
  annualInterest,
  borrowingLimit,
  equityValue,
  fixedAssetsValue,
  inventoryValue,
  loanInterestRate,
  monthlyBurden,
  sharePriceOf,
  totalAssets,
  totalLiabilities,
  valuationOf,
} from '../../game/finance';
import { companyRelativeShare } from '../../game/market';
import { currentReferencePrice, economicOutlook } from '../../game/economy';
import { formatDate, formatNumber, moneyShort } from '../../game/rng';
import {
  Badge,
  Button,
  ConfirmButton,
  Empty,
  Field,
  InfoNote,
  KeyValue,
  Modal,
  Panel,
  Progress,
  Stat,
  Table,
  Tabs,
  Td,
  TextInput,
  Th,
} from '../ui';
import { IndicatorChart, MoneyTrendChart, ShareBarChart } from '../charts';
import { INDUSTRIES as INDUSTRY_DEFS } from '../../game/data/industries';

const CYCLE_LABEL: Record<string, string> = {
  expansion: '확장 국면',
  peak: '정점',
  recession: '침체 국면',
  trough: '바닥 국면',
};

const PERSONALITY_LABEL: Record<string, string> = {
  aggressive: '공격형',
  balanced: '균형형',
  cautious: '보수형',
  visionary: '혁신형',
  frugal: '효율형',
};

const CATEGORY_LABEL: Record<TransactionCategory, string> = {
  revenue: '매출',
  cogs: '생산 원가',
  salary: '인건비',
  marketing: '마케팅',
  rnd: '연구개발',
  upkeep: '시설 유지',
  interest: '이자',
  tax: '세금',
  capex: '시설 투자',
  loan: '대출',
  repayment: '대출 상환',
  equity: '자본 조달',
  dividend: '배당',
  acquisition: '인수',
  'sale-asset': '자산 매각',
  grant: '보조금',
  other: '기타',
};

export function FinanceScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const act = useGameStore((state) => state.act);
  const [tab, setTab] = useState<'income' | 'balance' | 'cash' | 'funding'>('income');
  const [loanOpen, setLoanOpen] = useState(false);
  const [loanAmount, setLoanAmount] = useState(50_000_000_000);
  const openLoanModal = () => {
    const affordable = Math.max(100_000_000, Math.floor(limit / 100_000_000) * 100_000_000);
    setLoanAmount(Math.min(50_000_000_000, affordable));
    setLoanOpen(true);
  };
  const [repayTarget, setRepayTarget] = useState<string | null>(null);
  const [repayAmount, setRepayAmount] = useState(0);
  const last = company.monthly[company.monthly.length - 1];
  const month = company.currentMonth;
  const limit = borrowingLimit(company, world);
  const rate = loanInterestRate(company, world);
  const valuation = valuationOf(company, world);

  const cashFlow = useMemo(() => {
    const since = world.clock.day - 30;
    const map = new Map<TransactionCategory, number>();
    for (const entry of company.ledger) {
      if (entry.day < since) continue;
      map.set(entry.category, (map.get(entry.category) ?? 0) + entry.amount);
    }
    return [...map.entries()].filter(([, amount]) => Math.abs(amount) > 1).sort((a, b) => b[1] - a[1]);
  }, [company.ledger, world.clock.day]);

  const profit = last
    ? {
        revenue: last.revenue,
        cogs: last.cogs,
        gross: last.grossProfit,
        salaries: last.salaries,
        marketing: last.marketing,
        rnd: last.rnd,
        upkeep: last.upkeep,
        other: last.other,
        operating: last.operatingProfit,
        interest: last.interest,
        tax: last.tax,
        net: last.netIncome,
      }
    : {
        revenue: month.revenue,
        cogs: month.cogs,
        gross: month.revenue - month.cogs,
        salaries: month.salaries,
        marketing: month.marketing,
        rnd: month.rnd,
        upkeep: month.upkeep,
        other: month.other,
        operating: month.revenue - month.cogs - month.salaries - month.marketing - month.rnd - month.upkeep - month.other,
        interest: month.interest,
        tax: month.tax,
        net: month.revenue - month.cogs - month.salaries - month.marketing - month.rnd - month.upkeep - month.other - month.interest - month.tax,
      };

  const assets = totalAssets(company, world);
  const liabilities = totalLiabilities(company);
  const currentAnnualInterest = annualInterest(company, world);
  const inventory = inventoryValue(company, world);
  const fixed = fixedAssetsValue(company);
  const equity = equityValue(company, world);
  const repayLoan = company.loans.find((loan) => loan.id === repayTarget);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="현금" value={`${moneyShort(company.cash)}원`} hint={`월 지출 ${moneyShort(monthlyBurden(company, world))}원`} tone={company.cash < 0 ? 'negative' : 'default'} />
        <Stat label="총자산" value={`${moneyShort(assets)}원`} hint={`재고 ${moneyShort(inventory)} · 시설 ${moneyShort(fixed)}`} />
        <Stat label="부채 / 자본" value={`${moneyShort(liabilities)} / ${moneyShort(equity)}`} hint={`부채비율 ${equity > 0 ? ((liabilities / equity) * 100).toFixed(0) : '—'}%`} tone={liabilities > equity ? 'warning' : 'default'} />
        <Stat label="기업가치" value={`${moneyShort(valuation)}원`} hint={`신용 ${company.creditRating} · 주가 ${Math.round(sharePriceOf(company, world)).toLocaleString()}원`} tone="accent" />
      </div>

      <Tabs
        tabs={[
          { id: 'income', label: '손익계산서' },
          { id: 'balance', label: '재무상태표' },
          { id: 'cash', label: '현금흐름' },
          { id: 'funding', label: '자금 조달' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'income' && (
        <div className="grid gap-4 xl:grid-cols-[1fr_1.2fr]">
          <Panel title={last ? `${last.label} 손익계산서` : '이번 달 손익 (진행 중)'} subtitle={last ? `${formatDate(last.startDay)} ~ ${formatDate(last.endDay)}` : '30일마다 마감됩니다'}>
            <div className="space-y-1">
              <Line label="매출" value={profit.revenue} strong />
              <Line label="매출원가" value={-profit.cogs} />
              <Line label="매출총이익" value={profit.gross} strong border />
              <Line label="인건비" value={-profit.salaries} />
              <Line label="마케팅비" value={-profit.marketing} />
              <Line label="연구개발비" value={-profit.rnd} />
              <Line label="시설 유지비" value={-profit.upkeep} />
              <Line label="기타 비용" value={-profit.other} />
              <Line label="영업이익" value={profit.operating} strong border />
              <Line label="이자 비용" value={-profit.interest} />
              <Line label="법인세" value={-profit.tax} />
              <Line label="순이익" value={profit.net} strong border />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={openLoanModal}>대출 받기</Button>
              <Button size="sm" variant="secondary" onClick={() => act((state) => dividendAction(state, company.dividendPayoutRate))}>배당</Button>
              <Button size="sm" variant="secondary" onClick={() => act((state) => issueSharesAction(state, 0.1))}>신주 10% 발행</Button>
            </div>
          </Panel>
          <Panel title="월간 순이익 추이" subtitle="최근 12개월">
            {company.monthly.length === 0 ? (
              <Empty title="결산 데이터가 없습니다" hint="게임을 30일 이상 진행하세요." />
            ) : (
              <MoneyTrendChart
                data={company.monthly.slice(-12).map((record) => ({
                  label: record.label.replace('년 ', '.').replace('월', ''),
                  revenue: Math.round(record.revenue),
                  netIncome: Math.round(record.netIncome),
                  operatingProfit: Math.round(record.operatingProfit),
                }))}
                series={[
                  { key: 'revenue', name: '매출', color: '#38bdf8' },
                  { key: 'operatingProfit', name: '영업이익', color: '#e7c463' },
                  { key: 'netIncome', name: '순이익', color: '#34d399' },
                ]}
              />
            )}
            <div className="mt-3 grid grid-cols-3 gap-2">
              <KeyValue label="매출총이익률" value={`${profit.revenue > 0 ? ((profit.gross / profit.revenue) * 100).toFixed(1) : 0}%`} />
              <KeyValue label="영업이익률" value={`${profit.revenue > 0 ? ((profit.operating / profit.revenue) * 100).toFixed(1) : 0}%`} />
              <KeyValue label="순이익률" value={`${profit.revenue > 0 ? ((profit.net / profit.revenue) * 100).toFixed(1) : 0}%`} />
            </div>
          </Panel>
        </div>
      )}

      {tab === 'balance' && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel title="재무상태표" subtitle={last ? `${last.label} 기준` : '현재 기준'}>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">자산</div>
            <Line label="현금" value={Math.max(0, company.cash)} />
            <Line label="재고자산" value={inventory} />
            <Line label="유형자산 (시설)" value={fixed} />
            <Line label="자산 총계" value={assets} strong border />
            <div className="mb-1 mt-4 text-[10px] font-semibold uppercase tracking-wider text-slate-500">부채와 자본</div>
            <Line label="차입금" value={company.debt} />
            <Line label="마이너스 현금(당좌차월)" value={Math.max(0, -company.cash)} />
            <Line label="부채 총계" value={liabilities} strong border />
            <Line label="자본 총계" value={equity} strong />
            <Line label="부채 + 자본" value={liabilities + equity} strong border />
            <InfoNote tone="muted">
              현금이 음수이면 당좌차월을 부채로 계산합니다. 자산은 양수 현금, 재고, 시설 장부가액의 합이며 자산 = 부채 + 자본이 일치합니다.
            </InfoNote>
          </Panel>
          <Panel title="신용과 부채" subtitle="재무 건전성이 조달 비용을 결정합니다.">
            <div className="grid grid-cols-2 gap-x-4">
              <KeyValue label="신용등급" value={company.creditRating} tone={company.creditRating === 'D' ? 'negative' : 'positive'} />
              <KeyValue label="신규 대출 금리" value={`${(rate * 100).toFixed(2)}%`} />
              <KeyValue label="대출 한도" value={`${moneyShort(limit)}원`} />
              <KeyValue label="총 차입금" value={`${moneyShort(company.debt)}원`} />
              <KeyValue label="기존 대출 연간 이자" value={`${moneyShort(currentAnnualInterest)}원`} />
              <KeyValue label="부채비율" value={`${equity > 0 ? ((liabilities / equity) * 100).toFixed(0) : '—'}%`} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {company.loans.map((loan) => (
                <div key={loan.id} className="w-full rounded-lg border border-white/5 bg-white/[0.02] p-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">대출 · 연 {(loan.rateAnnual * 100).toFixed(2)}%</span>
                    <span className="tabular text-slate-200">{moneyShort(loan.balance)}원</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="text-[10px] text-slate-600">만기 {loan.termMonths}개월 상품</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setRepayTarget(loan.id);
                        setRepayAmount(loan.balance);
                      }}
                    >
                      상환
                    </Button>
                  </div>
                </div>
              ))}
              {company.loans.length === 0 && <Empty title="대출이 없습니다" hint="필요할 때 자금을 조달할 수 있습니다." />}
            </div>
          </Panel>
        </div>
      )}

      {tab === 'cash' && (
        <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
          <Panel title="최근 30일 현금흐름" subtitle="거래 기록에서 집계">
            <div className="space-y-1">
              {cashFlow.map(([category, amount]) => (
                <Line key={category} label={CATEGORY_LABEL[category] ?? category} value={amount} />
              ))}
              {cashFlow.length === 0 && <Empty title="거래 기록이 없습니다" />}
            </div>
            <div className="mt-3 border-t border-white/5 pt-2">
              <Line label="순현금흐름" value={cashFlow.reduce((total, [, amount]) => total + amount, 0)} strong />
            </div>
          </Panel>
          <Panel title="거래 기록" subtitle="최근 20건 · 모든 자금 이동은 기록됩니다">
            <Table>
              <thead>
                <tr>
                  <Th>일자</Th>
                  <Th>구분</Th>
                  <Th align="right">금액</Th>
                  <Th align="right">잔액</Th>
                </tr>
              </thead>
              <tbody>
                {company.ledger.slice(-20).reverse().map((entry) => (
                  <tr key={entry.id}>
                    <Td>{formatDate(entry.day)}</Td>
                    <Td>{CATEGORY_LABEL[entry.category] ?? entry.category}</Td>
                    <Td align="right" className={entry.amount >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                      {entry.amount >= 0 ? '+' : ''}{moneyShort(entry.amount)}
                    </Td>
                    <Td align="right">{moneyShort(entry.balanceAfter)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Panel>
        </div>
      )}

      {tab === 'funding' && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel title="자금 조달" subtitle="대출, 신주 발행, IPO">
            <div className="space-y-3">
              <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-slate-200">은행 대출</div>
                    <div className="text-[10px] text-slate-500">신용 {company.creditRating} · 연 {(rate * 100).toFixed(2)}% · 한도 {moneyShort(limit)}원</div>
                  </div>
                  <Button size="sm" onClick={openLoanModal}>대출 신청</Button>
                </div>
              </div>
              <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-slate-200">신주 발행</div>
                    <div className="text-[10px] text-slate-500">주가의 93% 발행 · 지분 희석</div>
                  </div>
                  <div className="flex gap-1">
                    <Button size="sm" variant="secondary" onClick={() => act((state) => issueSharesAction(state, 0.05))}>5%</Button>
                    <Button size="sm" variant="secondary" onClick={() => act((state) => issueSharesAction(state, 0.1))}>10%</Button>
                    <Button size="sm" variant="secondary" onClick={() => act((state) => issueSharesAction(state, 0.2))}>20%</Button>
                  </div>
                </div>
              </div>
              <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-slate-200">전략적 투자 유치</div>
                    <div className="text-[10px] text-slate-500">현금 20억원 이하일 때 지분 일부를 넘기고 투자를 받습니다.</div>
                  </div>
                  <Button size="sm" variant="secondary" disabled={company.cash > 20_000_000_000} onClick={() => act((state) => acceptInvestment(state))}>
                    투자 유치
                  </Button>
                </div>
              </div>
              <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-slate-200">IPO 상장</div>
                    <div className="text-[10px] text-slate-500">최소 기업가치 3,000억원 · 현재 {moneyShort(valuation)}원</div>
                  </div>
                  <Button size="sm" variant="gold" disabled={company.ipoDone} onClick={() => act((state) => ipoAction(state))}>
                    {company.ipoDone ? '상장 완료' : 'IPO 신청'}
                  </Button>
                </div>
              </div>
              <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-slate-200">배당</div>
                    <div className="text-[10px] text-slate-500">최근 12개월 순이익의 {(company.dividendPayoutRate * 100).toFixed(0)}%</div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => act((state) => dividendAction(state, company.dividendPayoutRate))}>배당 실시</Button>
                </div>
              </div>
            </div>
          </Panel>
          <Panel title="조달 비용 비교" subtitle="현재 신용 등급 기준">
            <div className="space-y-2">
              <KeyValue label="신용등급" value={company.creditRating} />
              <KeyValue label="대출 금리" value={`${(rate * 100).toFixed(2)}%`} />
              <KeyValue label="연간 이자 부담 (한도 전액)" value={`${moneyShort(limit * rate)}원`} />
              <KeyValue label="주식 발행가" value={`${Math.round(sharePriceOf(company, world) * 0.93).toLocaleString()}원`} />
            </div>
            <InfoNote tone="muted">
              대출은 이자 비용이 발생하지만 지분 희석이 없습니다. 신주 발행은 현금 부담이 없지만 기존 주주 지분이 줄어듭니다. IPO는 성장 단계에서 큰 자금을 확보합니다.
            </InfoNote>
          </Panel>
        </div>
      )}

      <Modal
        open={loanOpen}
        onClose={() => setLoanOpen(false)}
        title="은행 대출"
        subtitle={`신용 ${company.creditRating} · 금리 ${(rate * 100).toFixed(2)}% · 가능 한도 ${moneyShort(limit)}원`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setLoanOpen(false)}>취소</Button>
            <Button
              disabled={loanAmount < 100_000_000 || loanAmount > limit}
              onClick={() => {
                act((worldState) => loanAction(worldState, loanAmount));
                setLoanOpen(false);
              }}
            >
              대출 실행
            </Button>
          </>
        }
      >
        <Field label="대출 금액 (원)" hint="최소 1억원">
          <TextInput type="number" step={100_000_000} value={loanAmount} onChange={(event) => setLoanAmount(Number(event.target.value))} />
        </Field>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[1_000_000_000, 3_000_000_000, 5_000_000_000, 10_000_000_000, 30_000_000_000, 50_000_000_000]
            .filter((amount) => amount <= limit)
            .map((amount) => (
              <Button key={amount} size="sm" variant="secondary" onClick={() => setLoanAmount(amount)}>
                {moneyShort(amount)}원
              </Button>
            ))}
          <Button size="sm" variant="secondary" onClick={() => setLoanAmount(Math.max(100_000_000, Math.floor(limit / 100_000_000) * 100_000_000))}>
            최대 {moneyShort(limit)}원
          </Button>
        </div>
        <div className="mt-3 rounded-md border border-white/5 bg-white/[0.02] p-2 text-[11px] text-slate-500">
          {loanAmount > limit ? (
            <span className="text-rose-300">대출 한도를 초과했습니다. 최대 {moneyShort(limit)}원까지 가능합니다.</span>
          ) : (
            <>연 이자 예상 {moneyShort(loanAmount * rate)}원 · 월 {moneyShort((loanAmount * rate) / 12)}원</>
          )}
        </div>
      </Modal>

      <Modal
        open={!!repayLoan}
        onClose={() => setRepayTarget(null)}
        title="대출 상환"
        subtitle={repayLoan ? `잔액 ${moneyShort(repayLoan.balance)}원 · 연 ${(repayLoan.rateAnnual * 100).toFixed(2)}%` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRepayTarget(null)}>취소</Button>
            <Button
              onClick={() => {
                if (!repayLoan) return;
                act((worldState) => repayLoanAction(worldState, repayLoan.id, repayAmount));
                setRepayTarget(null);
              }}
            >
              상환
            </Button>
          </>
        }
      >
        <Field label="상환 금액 (원)">
          <TextInput type="number" step={10_000_000} value={repayAmount} onChange={(event) => setRepayAmount(Number(event.target.value))} />
        </Field>
      </Modal>
    </div>
  );
}

function Line({ label, value, strong = false, border = false }: { label: string; value: number; strong?: boolean; border?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-1 ${border ? 'border-t border-white/5' : ''}`}>
      <span className={`text-xs ${strong ? 'font-semibold text-slate-200' : 'text-slate-500'}`}>{label}</span>
      <span className={`tabular text-xs ${value < 0 ? 'text-rose-300' : strong ? 'text-slate-100' : 'text-slate-300'} ${strong ? 'font-semibold' : ''}`}>
        {moneyShort(value)}원
      </span>
    </div>
  );
}

export function MarketScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const [industry, setIndustry] = useState<IndustryId>(company.industry);
  const snapshot = world.market[industry];
  const state = world.industries[industry];
  const def = INDUSTRY_DEFS[industry];
  const playerProducts = company.products.filter((product) => product.status === 'active' && product.industry === industry);
  const entries = snapshot?.entries ?? [];
  const tracked = snapshot?.totalShareTracked ?? 0;
  const shareData = entries.slice(0, 8).map((entry) => ({
    name: entry.companyName.length > 9 ? `${entry.companyName.slice(0, 8)}…` : entry.companyName,
    share: tracked > 0 ? entry.share / tracked : 0,
    color: entry.color,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {INDUSTRY_IDS.map((id) => (
          <button
            key={id}
            onClick={() => setIndustry(id)}
            className={`rounded-md border px-2.5 py-1.5 text-[11px] ${
              industry === id ? 'border-cyan-400/50 bg-cyan-500/[0.08] text-cyan-200' : 'border-white/5 bg-white/[0.02] text-slate-400 hover:border-white/15'
            }`}
          >
            {INDUSTRY_DEFS[id].icon} {INDUSTRY_DEFS[id].name}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="시장 규모" value={`${moneyShort(state.marketSize)}원`} hint={`${def.name} 전체 시장`} />
        <Stat label="시장 성장률" value={`${(state.growthRate * 100).toFixed(2)}%`} hint="연간 기준 · 월별 갱신" tone={state.growthRate > 0.02 ? 'positive' : 'warning'} />
        <Stat label="평균 판매가" value={`${moneyShort(state.avgPrice)}원`} hint={`현재 기준가 ${moneyShort(currentReferencePrice(world, industry))}원`} />
        <Stat label="일일 시장 매출" value={`${moneyShort(snapshot?.dailyRevenue ?? 0)}원`} hint={`수요 지수 ${state.demandIndex.toFixed(2)}`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Panel title="시장 점유율" subtitle={`${def.name} · 추적 기업 기준 (기타 다수 사업자 제외)`}>
          {shareData.length === 0 ? (
            <Empty title="이 시장에 진출한 기업이 없습니다" hint="기업 확장 화면에서 신규 시장에 진출할 수 있습니다." />
          ) : (
            <ShareBarChart data={shareData} height={260} />
          )}
          <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
            추적 점유율은 플레이어와 경쟁사가 나눈 시장의 비중입니다. 전체 시장 점유율은 표에서 확인하세요. 가격, 품질, 브랜드, 기술, 판매망이 수요를 결정합니다.
          </p>
        </Panel>

        <Panel title="시장 참여 기업" subtitle="전체 시장 점유율">
          <Table>
            <thead>
              <tr>
                <Th>기업</Th>
                <Th align="right">추적 점유율</Th>
                <Th align="right">전체 점유율</Th>
                <Th align="right">일 매출</Th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.companyId} className={entry.isPlayer ? 'bg-cyan-500/[0.04]' : ''}>
                  <Td>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
                      <span className={entry.isPlayer ? 'font-medium text-cyan-300' : ''}>{entry.companyName}</span>
                    </span>
                  </Td>
                  <Td align="right">{tracked > 0 ? ((entry.share / tracked) * 100).toFixed(2) : '0.00'}%</Td>
                  <Td align="right">{(entry.share * 100).toFixed(4)}%</Td>
                  <Td align="right">{moneyShort(entry.revenue)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Panel>
      </div>

      <Panel title="내 제품의 시장 성과" subtitle={`${def.name} · ${playerProducts.length}개 제품`}>
        {playerProducts.length === 0 ? (
          <Empty title="이 시장에 판매 중인 제품이 없습니다" hint="기업 확장에서 신규 시장에 진출하거나 연구개발로 제품을 추가하세요." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>제품</Th>
                <Th align="right">가격</Th>
                <Th align="right">품질</Th>
                <Th align="right">브랜드</Th>
                <Th align="right">일 수요</Th>
                <Th align="right">추적 점유율</Th>
                <Th align="right">누적 판매</Th>
              </tr>
            </thead>
            <tbody>
              {playerProducts.map((product) => (
                <tr key={product.id}>
                  <Td className="font-medium text-slate-200">{product.name}</Td>
                  <Td align="right">{moneyShort(product.price)}원</Td>
                  <Td align="right">{product.quality.toFixed(0)}</Td>
                  <Td align="right">{product.brand.toFixed(0)}</Td>
                  <Td align="right">{product.dailyDemand.toFixed(1)}</Td>
                  <Td align="right">{(product.relativeShare * 100).toFixed(2)}%</Td>
                  <Td align="right">{formatNumber(product.soldUnits)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>

      <Panel title="전체 산업 동향" subtitle="시장 규모 순위">
        <Table>
          <thead>
            <tr>
              <Th>산업</Th>
              <Th align="right">시장 규모</Th>
              <Th align="right">성장률</Th>
              <Th align="right">진입장벽</Th>
              <Th align="right">수익성</Th>
              <Th align="right">참여 기업</Th>
            </tr>
          </thead>
          <tbody>
            {[...INDUSTRY_IDS]
              .sort((a, b) => world.industries[b].marketSize - world.industries[a].marketSize)
              .map((id) => (
                <tr key={id} className={id === company.industry ? 'bg-cyan-500/[0.03]' : ''}>
                  <Td>
                    {INDUSTRY_DEFS[id].icon} {INDUSTRY_DEFS[id].name}
                  </Td>
                  <Td align="right">{moneyShort(world.industries[id].marketSize)}</Td>
                  <Td align="right" className={world.industries[id].growthRate >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                    {(world.industries[id].growthRate * 100).toFixed(2)}%
                  </Td>
                  <Td align="right">{INDUSTRY_DEFS[id].entryBarrier === 'high' ? '높음' : INDUSTRY_DEFS[id].entryBarrier === 'medium' ? '보통' : '낮음'}</Td>
                  <Td align="right">{INDUSTRY_DEFS[id].profitability === 'high' ? '높음' : INDUSTRY_DEFS[id].profitability === 'medium' ? '보통' : '낮음'}</Td>
                  <Td align="right">{world.market[id]?.entries.length ?? 0}곳</Td>
                </tr>
              ))}
          </tbody>
        </Table>
      </Panel>
    </div>
  );
}

export function CompetitorsScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const act = useGameStore((state) => state.act);
  const [targetId, setTargetId] = useState<string | null>(null);
  const rivals = world.companies.filter((item) => !item.isPlayer).sort((a, b) => valuationOf(b, world) - valuationOf(a, world));
  const target = world.companies.find((item) => item.id === targetId);
  const targetPrice = target ? acquisitionEstimate(world, target.id) : 0;

  return (
    <div className="space-y-4">
      <InfoNote>
        경쟁사는 매달 가격, 마케팅, 연구개발, 인력, 설비를 스스로 결정합니다. 작은 기업은 인수할 수 있고, 파산한 기업은 시장에서 사라집니다.
      </InfoNote>

      <div className="grid gap-3 lg:grid-cols-2">
        {rivals.map((rival) => {
          const share = companyRelativeShare(world, rival, rival.industry);
          const price = acquisitionEstimate(world, rival.id);
          const affordable = company.cash >= price;
          return (
            <Panel
              key={rival.id}
              title={
                <span className="flex items-center gap-2">
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-md"
                    style={{ backgroundColor: `${rival.color}22`, border: `1px solid ${rival.color}55` }}
                  >
                    {rival.logoGlyph}
                  </span>
                  {rival.name}
                  {rival.bankrupt && <Badge tone="negative">파산</Badge>}
                </span>
              }
              subtitle={`${INDUSTRIES[rival.industry].name} · CEO ${rival.ceoName} · ${rival.hqCity}`}
              actions={
                <Badge tone={rival.bankrupt ? 'negative' : 'muted'}>
                  {rival.ai ? PERSONALITY_LABEL[rival.ai.personality] : '기업'}
                </Badge>
              }
            >
              <div className="grid grid-cols-2 gap-x-4">
                <KeyValue label="기업가치" value={`${moneyShort(valuationOf(rival, world))}원`} />
                <KeyValue label="최근 월매출" value={`${moneyShort(rival.lastMonthlyRevenue)}원`} />
                <KeyValue label="시장 점유율" value={`${(share * 100).toFixed(2)}%`} />
                <KeyValue label="브랜드 / 기술" value={`${rival.brand.toFixed(0)} / ${rival.tech.toFixed(0)}`} />
                <KeyValue label="직원" value={`${rival.employees.length}명`} />
                <KeyValue label="시설" value={`${rival.facilities.length}개`} />
                <KeyValue label="현금" value={`${moneyShort(rival.cash)}원`} />
                <KeyValue label="부채" value={`${moneyShort(rival.debt)}원`} />
              </div>
              {!rival.bankrupt && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {rival.products.slice(0, 3).map((product) => (
                    <Badge key={product.id} tone="muted">
                      {product.name} · {moneyShort(product.price)}원
                    </Badge>
                  ))}
                  {rival.products.length === 0 && <Badge tone="muted">판매 제품 없음</Badge>}
                </div>
              )}
              {!rival.isPlayer && !rival.bankrupt && (
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-[10px] text-slate-500">인수 예상가 {moneyShort(price)}원</span>
                  <Button
                    size="sm"
                    variant={affordable ? 'secondary' : 'ghost'}
                    disabled={!affordable}
                    onClick={() => setTargetId(rival.id)}
                  >
                    인수 검토
                  </Button>
                </div>
              )}
            </Panel>
          );
        })}
      </div>

      <Modal
        open={!!target}
        onClose={() => setTargetId(null)}
        title={target ? `${target.name} 인수` : '기업 인수'}
        subtitle="인수 시 제품, 인력, 시설, 부채가 모두 승계됩니다."
        footer={
          <>
            <Button variant="ghost" onClick={() => setTargetId(null)}>취소</Button>
            <Button
              disabled={!target || company.cash < targetPrice}
              onClick={() => {
                if (!target) return;
                act((worldState) => acquireAction(worldState, target.id));
                setTargetId(null);
              }}
            >
              인수 실행
            </Button>
          </>
        }
      >
        {target && (
          <div className="space-y-2 text-xs text-slate-400">
            <div className="flex justify-between">
              <span>인수 대금</span>
              <span className="tabular text-slate-100">{moneyShort(targetPrice)}원</span>
            </div>
            <div className="flex justify-between">
              <span>보유 현금</span>
              <span className="tabular text-slate-100">{moneyShort(company.cash)}원</span>
            </div>
            <div className="flex justify-between">
              <span>승계 부채</span>
              <span className="tabular text-rose-300">{moneyShort(target.debt)}원</span>
            </div>
            <div className="flex justify-between">
              <span>승계 제품</span>
              <span className="tabular text-slate-100">{target.products.filter((product) => product.status === 'active').length}개</span>
            </div>
            <div className="flex justify-between">
              <span>승계 인력</span>
              <span className="tabular text-slate-100">{target.employees.length}명 (관리 한도 내)</span>
            </div>
            <InfoNote tone="warning">인수 후 통합 비용이 발생하고 브랜드가 일부 희석될 수 있습니다.</InfoNote>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function EconomyScreen() {
  const world = useWorld();
  const economy = world.economy;
  const outlook = economicOutlook(world);
  const history = economy.history.slice(-36).map((point) => ({
    label: point.label.replace('년 ', '.').replace('월', ''),
    gdpGrowth: Number(point.gdpGrowth.toFixed(2)),
    interestRate: Number(point.interestRate.toFixed(2)),
    inflation: Number(point.inflation.toFixed(2)),
    consumerConfidence: Number(point.consumerConfidence.toFixed(1)),
    unemployment: Number(point.unemployment.toFixed(2)),
    commodityIndex: Number(point.commodityIndex.toFixed(3)),
  }));
  const industries = [...INDUSTRY_IDS].sort((a, b) => world.industries[b].growthRate - world.industries[a].growthRate);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="accent">{CYCLE_LABEL[economy.cycle]}</Badge>
        <Badge tone="muted">사이클 잔여 {economy.cycleMonthsLeft}개월</Badge>
        <span className="text-[11px] text-slate-500">경제 지표는 매달 갱신되고, 시장 규모와 수요는 매일 변합니다.</span>
      </div>

      <InfoNote tone={outlook.score > 0 ? 'accent' : 'warning'}>
        <span className="font-medium text-slate-200">경기 전망 ({outlook.score > 0 ? '+' : ''}{outlook.score.toFixed(0)})</span> · {outlook.summary}
      </InfoNote>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="GDP 성장률" value={`${economy.gdpGrowth.toFixed(2)}%`} tone={economy.gdpGrowth > 0 ? 'positive' : 'negative'} hint="연율 기준" />
        <Stat label="기준금리" value={`${economy.interestRate.toFixed(2)}%`} hint="대출 금리에 영향" />
        <Stat label="물가 상승률" value={`${economy.inflation.toFixed(2)}%`} tone={economy.inflation > 3.5 ? 'warning' : 'default'} hint={`원자재 지수 ${economy.commodityIndex.toFixed(2)}`} />
        <Stat label="소비자 심리" value={economy.consumerConfidence.toFixed(0)} hint={`실업률 ${economy.unemployment.toFixed(1)}% · 환율 ${formatNumber(economy.exchangeRate)}원`} tone={economy.consumerConfidence > 55 ? 'positive' : 'warning'} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="성장과 금리" subtitle="최근 36개월">
          {history.length < 2 ? (
            <Empty title="경제 데이터가 부족합니다" hint="몇 달 진행하면 추이가 표시됩니다." />
          ) : (
            <IndicatorChart
              data={history}
              series={[
                { key: 'gdpGrowth', name: 'GDP 성장률', color: '#38bdf8' },
                { key: 'interestRate', name: '기준금리', color: '#e7c463' },
              ]}
              suffix="%"
            />
          )}
        </Panel>
        <Panel title="물가와 소비 심리" subtitle="최근 36개월">
          {history.length < 2 ? (
            <Empty title="경제 데이터가 부족합니다" />
          ) : (
            <IndicatorChart
              data={history}
              series={[
                { key: 'inflation', name: '물가 상승률', color: '#fb7185' },
                { key: 'consumerConfidence', name: '소비 심리', color: '#34d399' },
              ]}
            />
          )}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
        <Panel title="산업별 성장률" subtitle="연간 기준 · 높은 순">
          <div className="space-y-2">
            {industries.map((id) => {
              const state = world.industries[id];
              const max = 0.16;
              return (
                <div key={id} className="flex items-center gap-3">
                  <span className="w-36 shrink-0 text-[11px] text-slate-400">
                    {INDUSTRY_DEFS[id].icon} {INDUSTRY_DEFS[id].name}
                  </span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full ${state.growthRate >= 0 ? 'bg-cyan-400' : 'bg-rose-400'}`}
                      style={{ width: `${Math.min(100, Math.abs(state.growthRate / max) * 100)}%` }}
                    />
                  </div>
                  <span className={`tabular w-14 text-right text-[11px] ${state.growthRate >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {(state.growthRate * 100).toFixed(2)}%
                  </span>
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel title="진행 중인 경제 이벤트" subtitle="비용, 수요, 생산에 영향을 줍니다.">
          {world.effects.length === 0 ? (
            <Empty title="특별한 경제 이벤트가 없습니다" hint="금리, 원자재, 규제, 소비 심리 이벤트가 발생할 수 있습니다." />
          ) : (
            <div className="space-y-2">
              {world.effects.map((effect) => (
                <div key={effect.id} className="rounded-lg border border-white/5 bg-white/[0.02] p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-200">{effect.label}</span>
                    <Badge tone={effect.daysLeft < 30 ? 'negative' : 'accent'}>{effect.daysLeft}일 남음</Badge>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-500">
                    <span>수요 ×{effect.demandMultiplier.toFixed(2)}</span>
                    <span>원가 ×{effect.costMultiplier.toFixed(2)}</span>
                    <span>생산 ×{effect.productionMultiplier.toFixed(2)}</span>
                    {effect.interestDelta !== 0 && <span>금리 {effect.interestDelta > 0 ? '+' : ''}{effect.interestDelta.toFixed(2)}%p</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Panel title="경제 타임라인" subtitle="최근 12개월 결산">
        <Table>
          <thead>
            <tr>
              <Th>시점</Th>
              <Th align="right">GDP</Th>
              <Th align="right">금리</Th>
              <Th align="right">물가</Th>
              <Th align="right">실업률</Th>
              <Th align="right">소비심리</Th>
              <Th align="right">환율</Th>
              <Th>국면</Th>
            </tr>
          </thead>
          <tbody>
            {economy.history.slice(-12).reverse().map((point) => (
              <tr key={point.month}>
                <Td>{point.label}</Td>
                <Td align="right">{point.gdpGrowth.toFixed(2)}%</Td>
                <Td align="right">{point.interestRate.toFixed(2)}%</Td>
                <Td align="right">{point.inflation.toFixed(2)}%</Td>
                <Td align="right">{point.unemployment.toFixed(2)}%</Td>
                <Td align="right">{point.consumerConfidence.toFixed(0)}</Td>
                <Td align="right">{formatNumber(point.exchangeRate)}</Td>
                <Td>{CYCLE_LABEL[point.cycle]}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Panel>

      <Panel title="경제 뉴스" subtitle="시장에 영향을 준 사건">
        <div className="space-y-2">
          {world.news.filter((news) => news.category === 'economy' || news.category === 'event').slice(0, 8).map((news) => (
            <div key={news.id} className="rounded-lg border border-white/5 bg-white/[0.02] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-200">{news.title}</span>
                <span className="text-[10px] text-slate-600">{news.date}</span>
              </div>
              <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">{news.body}</p>
            </div>
          ))}
          {world.news.filter((news) => news.category === 'economy' || news.category === 'event').length === 0 && (
            <Empty title="경제 뉴스가 없습니다" />
          )}
        </div>
      </Panel>
    </div>
  );
}
