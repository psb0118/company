import { useEffect, useMemo, useState } from 'react';
import type { FacilityType, IndustryId, ResearchType } from '../../types/game';
import { useCurrentCompany, useGameStore, useWorld } from '../../store/gameStore';
import { FACILITIES, INDUSTRIES, RESEARCH_DEFS } from '../../game/data/industries';
import { INDUSTRY_IDS } from '../../game/constants';
import { activeProducts, companyRelativeShare } from '../../game/market';
import {
  beginResearch,
  boostResearch,
  buildCompanyFacility,
  discontinueProduct,
  sellCompanyFacility,
  setMarketingBudget,
  setProductPrice,
  setProductProductionShare,
  setTargetInventory,
  stopResearch,
  upgradeCompanyFacility,
  runCampaign,
} from '../../game/actions';
import {
  activeResearch,
  estimateProjectCost,
  researchProgressRatio,
  researchSlots,
  researchSpeed,
} from '../../game/research';
import { inventoryCapacityValue, productionCapacityValue, stockDays, utilization } from '../../game/production';
import { departmentEffect } from '../../game/employees';
import { facilityBuildCost } from '../../game/city';
import { inventoryValue, productUnitCost, totalMonthlyUpkeep } from '../../game/finance';
import { formatNumber, moneyShort } from '../../game/rng';
import { currentReferencePrice } from '../../game/economy';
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
  SelectInput,
  Stat,
  Table,
  Td,
  TextInput,
  Th,
} from '../ui';

const FACILITY_ICONS: Record<FacilityType, string> = {
  hq: '🏛',
  factory: '🏭',
  lab: '🔬',
  logistics: '📦',
  office: '🏢',
  branch: '🌐',
};

export function ProductsScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const act = useGameStore((state) => state.act);
  const go = useGameStore((state) => state.go);
  const products = activeProducts(company);
  const discontinued = company.products.filter((product) => product.status === 'discontinued');
  const [priceTarget, setPriceTarget] = useState<string | null>(null);
  const [priceValue, setPriceValue] = useState(0);
  const [shareTarget, setShareTarget] = useState<string | null>(null);
  const [shareValue, setShareValue] = useState(1);

  const priceProduct = products.find((product) => product.id === priceTarget);
  const shareProduct = products.find((product) => product.id === shareTarget);
  const priceRef = priceProduct ? INDUSTRIES[priceProduct.industry] : null;
  const priceReference = priceProduct ? currentReferencePrice(world, priceProduct.industry) : 0;
  const priceCost = priceProduct ? productUnitCost(company, priceProduct, world) : 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="판매 제품" value={`${products.length}개`} hint={`단종 ${discontinued.length}개`} tone="accent" />
        <Stat label="총 판매량" value={formatNumber(products.reduce((total, product) => total + product.soldUnits, 0))} hint="누적 판매 수량" />
        <Stat
          label="누적 매출"
          value={`${moneyShort(products.reduce((total, product) => total + product.revenueTotal, 0))}원`}
          hint="제품 출시 이후 합계"
        />
        <Stat
          label="총 재고"
          value={`${moneyShort(inventoryValue(company, world))}원`}
          hint={`${Math.round(products.reduce((total, product) => total + product.inventoryUnits, 0)).toLocaleString()}개`}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <InfoNote>가격과 품질은 수요에 직접 영향을 줍니다. 생산 비중으로 한정된 생산 능력을 제품별로 배분하세요.</InfoNote>
        <Button size="sm" onClick={() => go('rnd')}>신제품 개발 →</Button>
      </div>

      {products.length === 0 ? (
        <Empty title="판매 중인 제품이 없습니다" hint="연구개발 화면에서 신제품 개발 프로젝트를 시작하세요." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {products.map((product) => {
            const industry = INDUSTRIES[product.industry];
            const cost = productUnitCost(company, product, world);
            const margin = product.price > 0 ? 1 - cost / product.price : 0;
            return (
              <Panel
                key={product.id}
                title={
                  <span className="flex items-center gap-2">
                    <span className="text-base">{industry.icon}</span>
                    {product.name}
                  </span>
                }
                subtitle={`${industry.name} · 출시 ${product.launchedDay}일차`}
                actions={<Badge tone={product.lostUnits > product.dailyDemand * 0.1 ? 'warning' : 'positive'}>{product.lostUnits > product.dailyDemand * 0.1 ? '공급 부족' : '판매 중'}</Badge>}
              >
                <div className="grid grid-cols-3 gap-2">
                  <KeyValue label="가격" value={`${moneyShort(product.price)}원`} />
                  <KeyValue label="원가" value={`${moneyShort(cost)}원`} />
                  <KeyValue label="마진" value={`${(margin * 100).toFixed(1)}%`} tone={margin > 0.2 ? 'positive' : 'warning'} />
                  <KeyValue label="품질" value={product.quality.toFixed(1)} />
                  <KeyValue label="기술 수준" value={product.techLevel.toFixed(1)} />
                  <KeyValue label="브랜드" value={product.brand.toFixed(1)} />
                  <KeyValue label="일 수요" value={product.dailyDemand.toFixed(1)} />
                  <KeyValue label="재고" value={formatNumber(product.inventoryUnits)} />
                  <KeyValue label="점유율" value={`${(product.relativeShare * 100).toFixed(2)}%`} />
                </div>
                <div className="mt-3 flex items-center justify-between text-[10px] text-slate-500">
                  <span>누적 판매 {formatNumber(product.soldUnits)}개</span>
                  <span>미충족 수요 {Math.round(product.lostUnits).toLocaleString()}개</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setPriceTarget(product.id);
                      setPriceValue(product.price);
                    }}
                  >
                    가격 변경
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setShareTarget(product.id);
                      setShareValue(product.productionShare);
                    }}
                  >
                    생산 비중
                  </Button>
                  <ConfirmButton size="sm" onConfirm={() => act((worldState) => discontinueProduct(worldState, product.id))}>
                    단종
                  </ConfirmButton>
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      {discontinued.length > 0 && (
        <Panel title="단종 제품" subtitle="시장에서 철수한 제품">
          <div className="flex flex-wrap gap-2">
            {discontinued.map((product) => (
              <Badge key={product.id} tone="muted">
                {product.name} · 누적 {formatNumber(product.soldUnits)}개
              </Badge>
            ))}
          </div>
        </Panel>
      )}

      <Modal
        open={!!priceProduct}
        onClose={() => setPriceTarget(null)}
        title="가격 변경"
        subtitle={priceProduct?.name}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPriceTarget(null)}>취소</Button>
            <Button
              onClick={() => {
                if (!priceProduct) return;
                act((worldState) => setProductPrice(worldState, priceProduct.id, priceValue));
                setPriceTarget(null);
              }}
            >
              적용
            </Button>
          </>
        }
      >
        {priceProduct && priceRef && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md border border-white/5 bg-white/[0.02] p-2">
                <div className="text-[10px] text-slate-500">생산 원가</div>
                <div className="tabular text-xs text-slate-200">{moneyShort(priceCost)}원</div>
              </div>
              <div className="rounded-md border border-white/5 bg-white/[0.02] p-2">
                <div className="text-[10px] text-slate-500">예상 마진</div>
                <div className={`tabular text-xs ${priceValue > priceCost ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {priceValue > 0 ? ((1 - priceCost / priceValue) * 100).toFixed(1) : 0}%
                </div>
              </div>
              <div className="rounded-md border border-white/5 bg-white/[0.02] p-2">
                <div className="text-[10px] text-slate-500">시장 기준가</div>
                <div className="tabular text-xs text-slate-200">{moneyShort(priceReference)}원</div>
              </div>
            </div>
            <Field label="판매 가격 (원)" hint={`허용 범위: ${moneyShort(priceReference * 0.45)} ~ ${moneyShort(priceReference * 2.6)}원`}>
              <TextInput type="number" step={1000} value={priceValue} onChange={(event) => setPriceValue(Number(event.target.value))} />
            </Field>
            <div className="flex flex-wrap gap-2">
              {[0.9, 1, 1.1, 1.2].map((multiplier) => (
                <Button key={multiplier} size="sm" variant="secondary" onClick={() => setPriceValue(Math.round(priceReference * multiplier))}>
                  기준가 {multiplier === 1 ? '100%' : `${multiplier * 100}%`}
                </Button>
              ))}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!shareProduct}
        onClose={() => setShareTarget(null)}
        title="생산 비중 조정"
        subtitle="제품별로 생산 능력을 배분합니다."
        footer={
          <>
            <Button variant="ghost" onClick={() => setShareTarget(null)}>취소</Button>
            <Button
              onClick={() => {
                if (!shareProduct) return;
                act((worldState) => setProductProductionShare(worldState, shareProduct.id, shareValue));
                setShareTarget(null);
              }}
            >
              적용
            </Button>
          </>
        }
      >
        <Field label="생산 비중" hint="다른 제품과의 상대 비율입니다. 1은 기본값입니다.">
          <input type="range" min={0.1} max={3} step={0.05} value={shareValue} onChange={(event) => setShareValue(Number(event.target.value))} className="w-full" />
          <div className="tabular mt-1 text-right text-sm text-cyan-300">{shareValue.toFixed(2)}</div>
        </Field>
      </Modal>
    </div>
  );
}

export function ProductionScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const act = useGameStore((state) => state.act);
  const products = activeProducts(company);
  const capacity = productionCapacityValue(company, world);
  const used = utilization(company, world);
  const factories = company.facilities.filter((facility) => facility.type === 'factory');
  const warehouses = company.facilities.filter((facility) => facility.type === 'logistics');
  const inventoryCap = inventoryCapacityValue(company);
  const [targetDays, setTargetDays] = useState(world.settings.targetInventoryDays);
  const [buildType, setBuildType] = useState<FacilityType>('factory');

  useEffect(() => setTargetDays(world.settings.targetInventoryDays), [world.settings.targetInventoryDays]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="생산 능력" value={`${moneyShort(capacity)}원/일`} hint="원가 기준 생산 여력" tone="accent" />
        <Stat label="가동률" value={`${(used * 100).toFixed(0)}%`} hint={used > 0.85 ? '생산 병목 발생' : '여유 있음'} tone={used > 0.85 ? 'warning' : 'default'} />
        <Stat label="재고 자산" value={`${moneyShort(inventoryValue(company, world))}원`} hint={`평균 ${stockDays(company).toFixed(1)}일분`} />
        <Stat label="재고 한도" value={`${moneyShort(inventoryCap)}원`} hint={`물류센터 ${warehouses.reduce((total, f) => total + f.level, 0)}레벨`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <Panel title="생산 및 재고" subtitle="일일 생산 계획은 최근 수요와 목표 재고에 맞춰 자동 실행됩니다.">
          {products.length === 0 ? (
            <Empty title="생산 중인 제품이 없습니다" hint="제품을 출시하면 생산이 시작됩니다." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>제품</Th>
                  <Th align="right">일 생산</Th>
                  <Th align="right">일 수요</Th>
                  <Th align="right">재고</Th>
                  <Th align="right">재고일</Th>
                  <Th align="right">생산 비중</Th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.id}>
                    <Td>
                      <div className="font-medium text-slate-200">{product.name}</div>
                      <div className="text-[10px] text-slate-500">{INDUSTRIES[product.industry].name}</div>
                    </Td>
                    <Td align="right">{formatNumber(product.productionUnits)}</Td>
                    <Td align="right">{product.dailyDemand.toFixed(1)}</Td>
                    <Td align="right">{formatNumber(product.inventoryUnits)}</Td>
                    <Td align="right" className={product.inventoryUnits < product.dailyDemand * 3 ? 'text-amber-300' : ''}>
                      {(product.inventoryUnits / Math.max(1, product.dailyDemand)).toFixed(1)}
                    </Td>
                    <Td align="right">{product.productionShare.toFixed(2)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <div className="mt-4 rounded-lg border border-white/5 bg-ink-950/40 p-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-slate-300">목표 재고 일수</div>
                <div className="text-[10px] text-slate-500">수요 대비 며칠분의 재고를 유지할지 정합니다.</div>
              </div>
              <span className="tabular text-sm text-cyan-300">{targetDays}일</span>
            </div>
            <div className="mt-2 flex items-center gap-3">
              <input type="range" min={3} max={60} step={1} value={targetDays} onChange={(event) => setTargetDays(Number(event.target.value))} className="flex-1" />
              <Button size="sm" variant="secondary" onClick={() => act((worldState) => setTargetInventory(worldState, targetDays))}>
                적용
              </Button>
            </div>
          </div>
        </Panel>

        <Panel title="생산 확장" subtitle="공장과 물류센터를 건설해 능력을 늘립니다.">
          <div className="space-y-2">
            {(['factory', 'logistics', 'office'] as FacilityType[]).map((type) => {
              const def = FACILITIES[type];
              return (
                <button
                  key={type}
                  onClick={() => setBuildType(type)}
                  className={`w-full rounded-lg border p-2.5 text-left ${
                    buildType === type ? 'border-cyan-400/40 bg-cyan-500/[0.06]' : 'border-white/5 bg-white/[0.015] hover:border-white/15'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-200">
                      {FACILITY_ICONS[type]} {def.name}
                    </span>
                    <span className="tabular text-[11px] text-slate-400">{moneyShort(def.baseCost)}원</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500">{def.effect} · 건설 {def.buildDays}일</div>
                </button>
              );
            })}
          </div>
          <Button className="mt-3 w-full" onClick={() => act((worldState) => buildCompanyFacility(worldState, buildType))}>
            {FACILITIES[buildType].name} 건설 ({moneyShort(facilityBuildCost(buildType))}원)
          </Button>
          <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
            공장은 원가 기준 일 8,000만원의 생산 능력을 제공합니다. 물류센터는 재고 한도와 원가 절감에 기여합니다.
          </p>
        </Panel>
      </div>

      <Panel title="보유 시설" subtitle={`총 ${company.facilities.length}개 · 월 유지비 ${moneyShort(totalMonthlyUpkeep(company))}원`}>
        <div className="grid gap-2 md:grid-cols-2">
          {company.facilities.map((facility) => {
            const def = FACILITIES[facility.type];
            const building = facility.constructionDaysLeft > 0;
            return (
              <div key={facility.id} className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                      <span>{FACILITY_ICONS[facility.type]}</span>
                      {facility.name}
                      <Badge tone="muted">Lv.{facility.level}</Badge>
                      {building && <Badge tone="warning">공사 중</Badge>}
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      {def.effect} · 유지비 {moneyShort(def.upkeepMonthly)}원/월
                    </div>
                    {building && (
                      <div className="mt-1.5">
                        <Progress value={1 - facility.constructionDaysLeft / Math.max(1, def.buildDays)} tone="warning" height="h-1" />
                        <div className="mt-0.5 text-[10px] text-amber-300/80">잔여 {facility.constructionDaysLeft}일</div>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    <Button size="sm" variant="secondary" disabled={building || facility.level >= 5} onClick={() => act((worldState) => upgradeCompanyFacility(worldState, facility.id))}>
                      확장
                    </Button>
                    {facility.type !== 'hq' && (
                      <ConfirmButton size="sm" onConfirm={() => act((worldState) => sellCompanyFacility(worldState, facility.id))}>
                        매각
                      </ConfirmButton>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}

export function RnDScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const act = useGameStore((state) => state.act);
  const [type, setType] = useState<ResearchType>('product');
  const [productName, setProductName] = useState('');
  const [targetIndustry, setTargetIndustry] = useState<IndustryId>(company.industry);
  const [budget, setBudget] = useState(RESEARCH_DEFS.product.costMonthly);
  const used = activeResearch(company).length;
  const slots = researchSlots(company);
  const labs = company.facilities.filter((facility) => facility.type === 'lab');
  const active = company.research.filter((project) => !project.completed);
  const completed = company.research.filter((project) => project.completed).slice(-8).reverse();
  const monthlyRnd = active.reduce((total, project) => total + project.budgetMonthly, 0);

  useEffect(() => setBudget(RESEARCH_DEFS[type].costMonthly), [type]);
  useEffect(() => setTargetIndustry(company.industry), [company.industry]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="기술 수준" value={company.tech.toFixed(1)} hint={`연구 속도 ${(researchSpeed(company) * 100).toFixed(0)}%`} tone="accent" />
        <Stat label="연구 슬롯" value={`${used} / ${slots}`} hint={`연구소 ${labs.length}개`} tone={used >= slots ? 'warning' : 'default'} />
        <Stat label="특허" value={`${company.patents}건`} hint="기술 경쟁력과 평판에 기여" />
        <Stat label="월 R&D 지출" value={`${moneyShort(monthlyRnd)}원`} hint={`예산의 30일분`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1.2fr]">
        <Panel title="새 연구 프로젝트" subtitle="연구비는 매일 지출되며 완료 시 성과가 반영됩니다.">
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(RESEARCH_DEFS) as ResearchType[]).map((id) => (
              <button
                key={id}
                onClick={() => setType(id)}
                className={`rounded-md border p-2 text-left ${
                  type === id ? 'border-cyan-400/40 bg-cyan-500/[0.06]' : 'border-white/5 bg-white/[0.015] hover:border-white/15'
                }`}
              >
                <div className="text-xs font-medium text-slate-200">
                  {RESEARCH_DEFS[id].icon} {RESEARCH_DEFS[id].name}
                </div>
                <div className="mt-0.5 text-[10px] leading-snug text-slate-500">{RESEARCH_DEFS[id].durationDays}일 · 월 {moneyShort(RESEARCH_DEFS[id].costMonthly)}원</div>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{RESEARCH_DEFS[type].description}</p>

          {type === 'product' && (
            <div className="mt-3 space-y-2">
              <Field label="신제품 이름">
                <TextInput value={productName} placeholder="예: 노바 스마트폰 X" onChange={(event) => setProductName(event.target.value)} />
              </Field>
              <Field label="대상 산업" hint="현재 산업이 아니면 신규 시장 진출 비용이 별도로 들지 않습니다. 확장 화면을 참고하세요.">
                <SelectInput value={targetIndustry} onChange={(event) => setTargetIndustry(event.target.value as IndustryId)}>
                  {INDUSTRY_IDS.map((id) => (
                    <option key={id} value={id}>
                      {INDUSTRIES[id].name}
                    </option>
                  ))}
                </SelectInput>
              </Field>
            </div>
          )}

          <div className="mt-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>월 연구 예산</span>
              <span className="tabular text-cyan-300">{moneyShort(budget)}원</span>
            </div>
            <input
              type="range"
              min={RESEARCH_DEFS[type].costMonthly * 0.5}
              max={RESEARCH_DEFS[type].costMonthly * 3}
              step={10_000_000}
              value={budget}
              onChange={(event) => setBudget(Number(event.target.value))}
              className="mt-1 w-full"
            />
            <div className="mt-0.5 flex justify-between text-[10px] text-slate-600">
              <span>최소</span>
              <span>예산이 높을수록 연구 속도가 빨라집니다</span>
              <span>최대</span>
            </div>
          </div>

          <Button
            className="mt-3 w-full"
            disabled={used >= slots}
            onClick={() => act((worldState) => beginResearch(worldState, type, { productName: productName || undefined, targetIndustry, budget }))}
          >
            {used >= slots ? '연구 슬롯 가득 참' : '연구 시작'}
          </Button>
          <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
            <span>연구소를 확장하면 슬롯과 속도가 증가합니다.</span>
            <Button size="sm" variant="ghost" onClick={() => act((worldState) => buildCompanyFacility(worldState, 'lab'))}>
              연구소 건설
            </Button>
          </div>
        </Panel>

        <Panel title="진행 중인 연구" subtitle={`${active.length}개 프로젝트`}>
          {active.length === 0 ? (
            <Empty title="진행 중인 연구가 없습니다" hint="신제품, 생산 기술, 원가 절감 등 장기 경쟁력을 확보하세요." />
          ) : (
            <div className="space-y-3">
              {active.map((project) => {
                const ratio = researchProgressRatio(project);
                const remaining = Math.max(0, project.durationDays - project.progressDays);
                return (
                  <div key={project.id} className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-medium text-slate-200">
                          {RESEARCH_DEFS[project.type].icon} {project.name}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          월 {moneyShort(project.budgetMonthly)}원 · 잔여 {remaining.toFixed(0)}일 · 대상 {INDUSTRIES[project.targetIndustry].name}
                        </div>
                      </div>
                      <Badge tone="accent">{(ratio * 100).toFixed(0)}%</Badge>
                    </div>
                    <Progress value={ratio} className="mt-2" />
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-[10px] text-slate-500">잔여 예상 비용 {moneyShort(estimateProjectCost(project))}원</span>
                      <div className="flex gap-1">
                        <Button size="sm" variant="secondary" onClick={() => act((worldState) => boostResearch(worldState, project.id))}>
                          가속 투자
                        </Button>
                        <ConfirmButton size="sm" confirmLabel="중단 확인" onConfirm={() => act((worldState) => stopResearch(worldState, project.id))}>
                          중단
                        </ConfirmButton>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {completed.length > 0 && (
            <div className="mt-4 border-t border-white/5 pt-3">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">완료된 연구</div>
              <div className="space-y-1">
                {completed.map((project) => (
                  <div key={project.id} className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {RESEARCH_DEFS[project.type].icon} {project.name}
                    </span>
                    <span className="text-emerald-400/80">완료</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="기술 인프라" subtitle="연구소는 연구 속도와 슬롯을 늘립니다.">
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">연구소</div>
            <div className="mt-1 text-sm text-slate-200">{labs.length}개 · 총 {labs.reduce((total, facility) => total + facility.level, 0)}레벨</div>
            <div className="mt-1 text-[10px] text-slate-500">레벨당 연구 속도 +6%</div>
          </div>
          <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">R&D 조직 효과</div>
            <div className="mt-1 text-sm text-slate-200">{(departmentEffect(company, 'rnd') * 100).toFixed(0)}%</div>
            <div className="mt-1 text-[10px] text-slate-500">인원과 역량이 연구 속도를 결정합니다.</div>
          </div>
          <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">연구 슬롯</div>
            <div className="mt-1 text-sm text-slate-200">{used} / {slots} 사용</div>
            <div className="mt-1 text-[10px] text-slate-500">연구소 Lv.2마다 슬롯 +1</div>
          </div>
        </div>
      </Panel>
    </div>
  );
}

export function MarketingScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const act = useGameStore((state) => state.act);
  const [budget, setBudget] = useState(company.marketingBudgetMonthly);
  const [campaign, setCampaign] = useState(5_000_000_000);
  const effect = departmentEffect(company, 'marketing');
  const spendScale = Math.sqrt(Math.max(0, budget) / 1e8);
  const topBrands = useMemo(
    () =>
      world.companies
        .filter((item) => !item.bankrupt)
        .slice()
        .sort((a, b) => b.brand - a.brand)
        .slice(0, 6),
    [world.companies, world.clock.day],
  );

  useEffect(() => setBudget(company.marketingBudgetMonthly), [company.marketingBudgetMonthly]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="브랜드 가치" value={company.brand.toFixed(1)} hint="가격 프리미엄과 수요에 기여" tone="gold" icon="✦" />
        <Stat label="마케팅 조직" value={`${(effect * 100).toFixed(0)}%`} hint="마케팅 부서의 실행 역량" tone="accent" />
        <Stat label="월 예산" value={`${moneyShort(company.marketingBudgetMonthly)}원`} hint={`매출 대비 ${((company.marketingBudgetMonthly / Math.max(1, company.lastMonthlyRevenue)) * 100).toFixed(1)}%`} />
        <Stat label="해외 지사" value={`${company.facilities.filter((f) => f.type === 'branch').length}개`} hint="브랜드 확장과 수요에 기여" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
        <Panel title="마케팅 예산" subtitle="브랜드는 매일 조금씩 성장하고, 예산이 없으면 서서히 감소합니다.">
          <div className="rounded-lg border border-white/5 bg-ink-950/40 p-4">
            <div className="flex items-end justify-between">
              <span className="text-xs text-slate-500">월 예산</span>
              <span className="tabular text-2xl font-semibold text-cyan-300">{moneyShort(budget)}원</span>
            </div>
            <input
              type="range"
              min={0}
              max={2_000_000_000}
              step={10_000_000}
              value={Math.min(budget, 2_000_000_000)}
              onChange={(event) => setBudget(Number(event.target.value))}
              className="mt-3 w-full"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-600">
              <span>0원</span>
              <span>20억원</span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md border border-white/5 bg-white/[0.02] p-2">
                <div className="text-[10px] text-slate-500">예상 일일 브랜드 성장</div>
                <div className="tabular mt-0.5 text-sm text-emerald-300">+{(0.02 * (0.45 + effect) * (0.5 + spendScale * 0.9) * 0.5).toFixed(3)}</div>
              </div>
              <div className="rounded-md border border-white/5 bg-white/[0.02] p-2">
                <div className="text-[10px] text-slate-500">월 브랜드 성장</div>
                <div className="tabular mt-0.5 text-sm text-emerald-300">+{(0.02 * (0.45 + effect) * (0.5 + spendScale * 0.9) * 15).toFixed(2)}</div>
              </div>
              <div className="rounded-md border border-white/5 bg-white/[0.02] p-2">
                <div className="text-[10px] text-slate-500">연간 비용</div>
                <div className="tabular mt-0.5 text-sm text-slate-200">{moneyShort(budget * 12)}</div>
              </div>
            </div>
            <Button className="mt-3 w-full" size="sm" onClick={() => act((worldState) => setMarketingBudget(worldState, budget))}>
              예산 적용
            </Button>
          </div>

          <div className="mt-4">
            <div className="mb-2 text-xs font-medium text-slate-300">즉시 캠페인</div>
            <div className="flex flex-wrap gap-1.5">
              {[5_000_000_000, 10_000_000_000, 20_000_000_000, 30_000_000_000].map((amount) => (
                <Button key={amount} size="sm" variant={campaign === amount ? 'secondary' : 'ghost'} onClick={() => setCampaign(amount)}>
                  {moneyShort(amount)}원
                </Button>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[10px] text-slate-500">
                예상 브랜드 상승 +{(Math.sqrt(campaign / 1e8) * 0.45 * (0.5 + effect)).toFixed(2)} · 평판 보조 상승
              </span>
              <ConfirmButton variant="primary" size="sm" confirmLabel="캠페인 실행" onConfirm={() => act((worldState) => runCampaign(worldState, campaign))}>
                캠페인 실행 ({moneyShort(campaign)}원)
              </ConfirmButton>
            </div>
          </div>
        </Panel>

        <Panel title="브랜드 경쟁" subtitle="전체 기업 브랜드 순위 (추적 기업 포함)">
          <div className="space-y-2.5">
            {topBrands.map((item) => (
              <div key={item.id}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className={item.isPlayer ? 'font-semibold text-cyan-300' : 'text-slate-400'}>
                    {item.logoGlyph} {item.name}
                  </span>
                  <span className="tabular text-slate-300">{item.brand.toFixed(1)}</span>
                </div>
                <Progress value={item.brand / 100} tone={item.isPlayer ? 'accent' : 'warning'} className="mt-1" />
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-lg border border-white/5 bg-white/[0.02] p-3 text-[11px] leading-relaxed text-slate-500">
            브랜드는 <span className="text-slate-300">품질·기술·평판</span>과 함께 수요를 결정합니다. 광고만으로는 제품 경쟁력을 대체할 수 없습니다. 시장 점유율이 높아질수록 경쟁사도 마케팅을 늘립니다.
          </div>
        </Panel>
      </div>

      <Panel title="마케팅 부서" subtitle="조직 역량이 캠페인 효율을 결정합니다.">
        <div className="grid gap-3 sm:grid-cols-3">
          <InfoNote>브랜드가 높을수록 같은 예산의 성장 폭은 줄어듭니다(상한 접근).</InfoNote>
          <InfoNote tone="muted">경제 침체기에는 광고 효율이 낮아질 수 있습니다.</InfoNote>
          <InfoNote tone="muted">해외 지사는 브랜드 성장과 수요 확장에 보너스를 줍니다.</InfoNote>
        </div>
      </Panel>
    </div>
  );
}
