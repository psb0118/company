import { useCurrentCompany, useGameStore, useWorld } from '../../store/gameStore';
import { INDUSTRIES } from '../../game/data/industries';
import { companyRelativeShare } from '../../game/market';
import { equityValue, monthlyBurden, productUnitCost, valuationOf } from '../../game/finance';
import { formatDate, moneyShort } from '../../game/rng';
import { Badge, Button, Panel, Progress, Stat, Table, Td, Th } from '../ui';
import { MoneyTrendChart, ShareBarChart } from '../charts';
import { activeProducts } from '../../game/market';

export function DashboardScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const go = useGameStore((state) => state.go);
  const industry = INDUSTRIES[company.industry];
  const lastMonth = company.monthly[company.monthly.length - 1];
  const valuation = valuationOf(company, world);
  const equity = equityValue(company, world);
  const relativeShare = companyRelativeShare(world, company, company.industry);
  const entries = world.market[company.industry]?.entries ?? [];
  const rank = entries.findIndex((entry) => entry.isPlayer) + 1;
  const burden = monthlyBurden(company, world);
  const runway = burden > 0 ? company.cash / burden : 0;
  const products = activeProducts(company);
  const stockout = products.some((product) => product.dailyDemand > 0 && product.lostUnits > product.dailyDemand * 0.12);
  const capacityTight = products.some((product) => product.dailyDemand > 0 && product.inventoryUnits < product.dailyDemand * 3);
  const monthly = company.monthly.slice(-12).map((record) => ({
    label: record.label.replace('년 ', '.').replace('월', ''),
    revenue: Math.round(record.revenue),
    netIncome: Math.round(record.netIncome),
    operatingProfit: Math.round(record.operatingProfit),
  }));
  const shareData = entries.slice(0, 7).map((entry) => ({
    name: entry.companyName.length > 9 ? `${entry.companyName.slice(0, 8)}…` : entry.companyName,
    share: entry.share,
    color: entry.color,
  }));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="보유 현금"
          value={`${moneyShort(company.cash)}원`}
          hint={company.cash < 0 ? '마이너스 현금 — 즉시 자금 조달 필요' : `월 고정 지출 ${moneyShort(burden)}원 · ${runway.toFixed(1)}개월분`}
          tone={company.cash < 0 ? 'negative' : 'default'}
          icon="₩"
        />
        <Stat
          label={lastMonth ? `${lastMonth.label} 매출` : '이번 달 매출 (진행 중)'}
          value={`${moneyShort(lastMonth?.revenue ?? company.currentMonth.revenue)}원`}
          hint={lastMonth ? `순이익 ${moneyShort(lastMonth.netIncome)}원` : '30일마다 월간 결산'}
          tone="accent"
          icon="📈"
        />
        <Stat
          label="기업가치"
          value={`${moneyShort(valuation)}원`}
          hint={`자본총계 ${moneyShort(equity)}원 · 신용 ${company.creditRating}`}
          tone={valuation > 0 ? 'positive' : 'default'}
          icon="🏛"
        />
        <Stat
          label="경쟁사 대비 점유율"
          value={`${(relativeShare * 100).toFixed(2)}%`}
          hint={`${industry.name} · 추적 기업 ${rank}/${entries.length}위`}
          tone="warning"
          icon="🎯"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Panel
          title="실적 추이"
          subtitle="월간 매출과 순이익 (최근 12개월)"
          actions={<Badge tone="muted">{formatDate(world.clock.day)} 기준</Badge>}
        >
          {monthly.length === 0 ? (
            <div className="flex h-[220px] flex-col items-center justify-center gap-2 text-center">
              <div className="text-xs text-slate-500">첫 달이 아직 마감되지 않았습니다.</div>
              <div className="tabular text-2xl font-semibold text-cyan-300">{moneyShort(company.currentMonth.revenue)}원</div>
              <div className="text-[11px] text-slate-600">이번 달 누적 매출 · {world.clock.day}일 경과</div>
            </div>
          ) : (
            <MoneyTrendChart
              data={monthly}
              series={[
                { key: 'revenue', name: '매출', color: '#38bdf8' },
                { key: 'netIncome', name: '순이익', color: '#34d399' },
              ]}
            />
          )}
          <div className="mt-3 grid gap-2 border-t border-white/5 pt-3 sm:grid-cols-3">
            <div>
              <div className="text-[10px] uppercase tracking-wide text-slate-600">이번 달 매출</div>
              <div className="tabular text-sm font-medium text-slate-200">{moneyShort(company.currentMonth.revenue)}원</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wide text-slate-600">이번 달 생산</div>
              <div className="tabular text-sm font-medium text-slate-200">{Math.round(company.currentMonth.unitsProduced).toLocaleString()}개</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wide text-slate-600">이번 달 판매</div>
              <div className="tabular text-sm font-medium text-slate-200">{Math.round(company.currentMonth.unitsSold).toLocaleString()}개</div>
            </div>
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel title="경영 경보" subtitle="즉시 확인해야 할 사항">
            <div className="space-y-2">
              {company.cash < 0 && (
                <Alert tone="negative" title="현금 고갈" body={`현금 ${moneyShort(company.cash)}원. 대출, 신주 발행, 비용 절감이 필요합니다.`} action={() => go('finance')} />
              )}
              {company.cashNegativeDays >= 30 && (
                <Alert tone="negative" title={`적자 현금 ${company.cashNegativeDays}일째`} body="120일 지속 시 파산합니다. 유동성 확보가 시급합니다." action={() => go('finance')} />
              )}
              {stockout && (
                <Alert tone="warning" title="재고 부족" body="수요를 따라가지 못해 매출 기회를 잃고 있습니다. 생산 능력을 늘리세요." action={() => go('production')} />
              )}
              {capacityTight && !stockout && (
                <Alert tone="warning" title="재고 3일분 미만" body="수요가 증가하고 있습니다. 생산 확충을 검토하세요." action={() => go('production')} />
              )}
              {products.length === 0 && <Alert tone="warning" title="판매 중인 제품이 없습니다" body="연구개발에서 신제품을 개발하세요." action={() => go('rnd')} />}
              {company.research.filter((project) => !project.completed).length === 0 && (
                <Alert tone="accent" title="연구개발 유휴" body="기술 투자가 멈춰 있습니다. 경쟁사가 앞서갈 수 있습니다." action={() => go('rnd')} />
              )}
              {company.cash >= 0 && !stockout && products.length > 0 && (
                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.05] px-3 py-2 text-xs text-emerald-200/80">
                  큰 위험 신호가 없습니다. 성장 투자를 검토해 보세요.
                </div>
              )}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button size="sm" variant="secondary" onClick={() => go('products')}>
                제품 관리
              </Button>
              <Button size="sm" variant="secondary" onClick={() => go('rnd')}>
                연구개발
              </Button>
              <Button size="sm" variant="secondary" onClick={() => go('finance')}>
                자금 조달
              </Button>
              <Button size="sm" variant="secondary" onClick={() => go('city')}>
                3D 도시
              </Button>
            </div>
          </Panel>

          <Panel title="주요 뉴스" subtitle="경제와 기업 소식" actions={<Button size="sm" variant="ghost" onClick={() => go('economy')}>전체 보기</Button>}>
            <div className="space-y-2.5">
              {world.news.slice(0, 5).map((news) => (
                <div key={news.id} className="border-b border-white/[0.04] pb-2 last:border-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[11px] font-medium leading-snug text-slate-300">{news.title}</div>
                    <span className="shrink-0 text-[10px] text-slate-600">{news.date}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-slate-500">{news.body}</p>
                </div>
              ))}
              {world.news.length === 0 && <div className="text-xs text-slate-500">아직 뉴스가 없습니다.</div>}
            </div>
          </Panel>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Panel
          title="시장 경쟁 구도"
          subtitle={`${industry.name} · 추적 기업 점유율`}
          actions={<Button size="sm" variant="ghost" onClick={() => go('market')}>시장 분석 →</Button>}
        >
          <ShareBarChart data={shareData} height={210} />
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/5 pt-3">
            <Metric label="브랜드" value={company.brand.toFixed(1)} progress={company.brand / 100} />
            <Metric label="기술력" value={company.tech.toFixed(1)} progress={company.tech / 100} />
            <Metric label="평판" value={company.reputation.toFixed(0)} progress={company.reputation / 100} />
          </div>
        </Panel>

        <Panel
          title="제품 현황"
          subtitle={`${products.length}개 제품 판매 중`}
          actions={<Button size="sm" variant="ghost" onClick={() => go('products')}>관리 →</Button>}
        >
          {products.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">판매 중인 제품이 없습니다.</div>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>제품</Th>
                  <Th align="right">가격</Th>
                  <Th align="right">일 수요</Th>
                  <Th align="right">재고</Th>
                  <Th align="right">마진</Th>
                </tr>
              </thead>
              <tbody>
                {products.slice(0, 5).map((product) => {
                  const cost = productUnitCost(company, product, world);
                  return (
                    <tr key={product.id}>
                      <Td>
                        <div className="font-medium text-slate-200">{product.name}</div>
                        <div className="text-[10px] text-slate-500">품질 {product.quality.toFixed(0)} · 브랜드 {product.brand.toFixed(0)}</div>
                      </Td>
                      <Td align="right">{moneyShort(product.price)}원</Td>
                      <Td align="right">{product.dailyDemand.toFixed(1)}</Td>
                      <Td align="right" className={product.inventoryUnits < product.dailyDemand * 2 ? 'text-amber-300' : ''}>
                        {Math.round(product.inventoryUnits).toLocaleString()}
                      </Td>
                      <Td align="right" className={product.price > cost ? 'text-emerald-300' : 'text-rose-300'}>
                        {((1 - cost / product.price) * 100).toFixed(1)}%
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Alert({
  tone,
  title,
  body,
  action,
}: {
  tone: 'negative' | 'warning' | 'accent';
  title: string;
  body: string;
  action: () => void;
}) {
  const styles = {
    negative: 'border-rose-500/25 bg-rose-500/[0.07]',
    warning: 'border-amber-500/25 bg-amber-500/[0.06]',
    accent: 'border-cyan-500/20 bg-cyan-500/[0.05]',
  };
  return (
    <button onClick={action} className={`w-full rounded-lg border px-3 py-2 text-left ${styles[tone]}`}>
      <div className="text-[11px] font-semibold text-slate-200">{title}</div>
      <div className="mt-0.5 text-[10px] leading-relaxed text-slate-400">{body}</div>
    </button>
  );
}

function Metric({ label, value, progress }: { label: string; value: string; progress: number }) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-[10px] text-slate-500">
        <span>{label}</span>
        <span className="tabular text-slate-300">{value}</span>
      </div>
      <Progress value={progress} tone="accent" className="mt-1" />
    </div>
  );
}
