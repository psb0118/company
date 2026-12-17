import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { FacilityType, IndustryId } from '../../types/game';
import { useCurrentCompany, useGameStore, useWorld } from '../../store/gameStore';
import { FACILITIES, INDUSTRIES } from '../../game/data/industries';
import { INDUSTRY_IDS, SAVE_VERSION, SPEEDS } from '../../game/constants';
import { acquireAction, buildCompanyFacility, enterIndustry, expansionCost, acquisitionEstimate, setAutoSaveSettings } from '../../game/actions';
import { valuationOf } from '../../game/finance';
import { activeProducts } from '../../game/market';
import { formatDate, moneyShort } from '../../game/rng';
import { exportSave, importSaveText, pickSaveFile, SAVE_SLOTS, storageMode, type SaveSlotId } from '../../services/persistence';
import {
  Badge,
  Button,
  ConfirmButton,
  Empty,
  Field,
  InfoNote,
  KeyValue,
  Panel,
  SelectInput,
  Stat,
  Table,
  Td,
  TextInput,
  Th,
} from '../ui';
// 클라우드 패널은 열 때 불러옵니다. Firebase SDK도 그때 함께 내려받습니다.
const CloudSavesPanel = lazy(() => import('./CloudSaves'));
const GlobalMarketPanel = lazy(() => import('./GlobalMarket'));

function PanelFallback({ label }: { label: string }) {
  return (
    <div className="rounded-xl border border-white/5 bg-white/[0.02] p-4 text-xs text-slate-500">
      {label}을(를) 불러오는 중…
    </div>
  );
}

const FACILITY_ICONS: Record<FacilityType, string> = {
  hq: '🏛',
  factory: '🏭',
  lab: '🔬',
  logistics: '📦',
  office: '🏢',
  branch: '🌐',
};

export function ExpansionScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const act = useGameStore((state) => state.act);
  const [buildType, setBuildType] = useState<FacilityType>('branch');
  const activeIndustries = new Set(activeProducts(company).map((product) => product.industry));
  const rivals = world.companies
    .filter((item) => !item.isPlayer && !item.bankrupt)
    .map((rival) => ({ rival, price: acquisitionEstimate(world, rival.id) }))
    .sort((a, b) => a.price - b.price);
  const branches = company.facilities.filter((facility) => facility.type === 'branch');
  const capabilities = company.facilities.reduce<Partial<Record<FacilityType, number>>>((total, facility) => {
    total[facility.type] = (total[facility.type] ?? 0) + facility.level;
    return total;
  }, {});

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="진출 산업" value={`${activeIndustries.size}개`} hint={`판매 제품 ${activeProducts(company).length}개`} tone="accent" />
        <Stat label="보유 시설" value={`${company.facilities.length}개`} hint={`월 유지비 ${moneyShort(company.facilities.reduce((total, facility) => total + FACILITIES[facility.type].upkeepMonthly * facility.level, 0))}원`} />
        <Stat label="해외 지사" value={`${branches.length}개`} hint="수요와 브랜드 확장 보너스" />
        <Stat label="인수 가능 자금" value={`${moneyShort(company.cash)}원`} hint="인수 대금으로 사용 가능" tone={company.cash > 0 ? 'positive' : 'negative'} />
      </div>

      <Panel title="신규 시장 진출" subtitle="초기 진출 비용을 지불하고 첫 제품을 출시합니다. 진입장벽이 높을수록 비용이 큽니다.">
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {INDUSTRY_IDS.map((id) => {
            const def = INDUSTRIES[id];
            const cost = expansionCost(world, id);
            const entered = activeIndustries.has(id);
            return (
              <div key={id} className={`rounded-lg border p-3 ${entered ? 'border-emerald-500/20 bg-emerald-500/[0.04]' : 'border-white/5 bg-white/[0.02]'}`}>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                    <span>{def.icon}</span>
                    {def.name}
                  </span>
                  {entered && <Badge tone="positive">진출 중</Badge>}
                </div>
                <div className="mt-1.5 space-y-0.5 text-[10px] text-slate-500">
                  <div className="flex justify-between"><span>시장 규모</span><span className="tabular">{moneyShort(world.industries[id].marketSize)}원</span></div>
                  <div className="flex justify-between"><span>성장률</span><span className="tabular">{(world.industries[id].growthRate * 100).toFixed(2)}%</span></div>
                  <div className="flex justify-between"><span>진입 비용</span><span className="tabular">{moneyShort(cost)}원</span></div>
                </div>
                <Button
                  size="sm"
                  className="mt-2 w-full"
                  variant="secondary"
                  disabled={entered || company.cash < cost}
                  onClick={() => act((worldState) => enterIndustry(worldState, id))}
                >
                  {entered ? '이미 진출' : company.cash < cost ? '자금 부족' : '시장 진출'}
                </Button>
              </div>
            );
          })}
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Panel title="인수합병 (M&A)" subtitle="경쟁사 지분을 인수해 제품, 인력, 시설을 확보합니다.">
          {rivals.length === 0 ? (
            <Empty title="인수 가능한 경쟁사가 없습니다" />
          ) : (
            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {rivals.map(({ rival, price }) => {
                const affordable = company.cash >= price;
                return (
                  <div key={rival.id} className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                          <span>{rival.logoGlyph}</span>
                          {rival.name}
                          <Badge tone="muted">{INDUSTRIES[rival.industry].name}</Badge>
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          기업가치 {moneyShort(valuationOf(rival, world))}원 · 직원 {rival.employees.length}명 · 제품 {rival.products.length}개
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="tabular text-xs font-semibold text-slate-200">{moneyShort(price)}원</div>
                        <div className="text-[10px] text-slate-600">인수 예상가</div>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1">
                        {rival.products.slice(0, 2).map((product) => (
                          <Badge key={product.id} tone="muted">{product.name}</Badge>
                        ))}
                      </div>
                      <ConfirmButton
                        variant="primary"
                        confirmLabel={`${moneyShort(price)}원 인수`}
                        disabled={!affordable}
                        onConfirm={() => act((worldState) => acquireAction(worldState, rival.id))}
                      >
                        {affordable ? '인수 추진' : '자금 부족'}
                      </ConfirmButton>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <div className="space-y-4">
          <Panel title="글로벌 거점 확장" subtitle="지사와 사무실로 시장 접근성을 높입니다.">
            <div className="grid grid-cols-2 gap-1.5">
              {(['branch', 'office', 'lab', 'factory', 'logistics'] as FacilityType[]).map((type) => (
                <button
                  key={type}
                  onClick={() => setBuildType(type)}
                  className={`rounded-md border p-2 text-left ${
                    buildType === type ? 'border-cyan-400/40 bg-cyan-500/[0.06]' : 'border-white/5 bg-white/[0.015] hover:border-white/15'
                  }`}
                >
                  <div className="text-[11px] font-medium text-slate-200">{FACILITY_ICONS[type]} {FACILITIES[type].name}</div>
                  <div className="text-[10px] text-slate-500">{moneyShort(FACILITIES[type].baseCost)}원</div>
                </button>
              ))}
            </div>
            <div className="mt-2 rounded-md border border-white/5 bg-ink-950/40 p-2 text-[10px] leading-relaxed text-slate-500">
              {FACILITIES[buildType].effect} · {FACILITIES[buildType].buildDays}일 소요
            </div>
            <Button className="mt-2 w-full" size="sm" onClick={() => act((worldState) => buildCompanyFacility(worldState, buildType))}>
              {FACILITIES[buildType].name} 건설
            </Button>
          </Panel>

          <Panel title="시설 역량" subtitle="시설 레벨 합계">
            {(Object.keys(FACILITIES) as FacilityType[]).map((type) => {
              const count = company.facilities.filter((facility) => facility.type === type).length;
              const level = capabilities[type] ?? 0;
              return (
                <KeyValue key={type} label={`${FACILITY_ICONS[type]} ${FACILITIES[type].name}`} value={`${count}개 · Lv.${level}`} />
              );
            })}
          </Panel>
        </div>
      </div>

      <Panel title="사업 포트폴리오" subtitle="산업별 제품과 성과">
        <Table>
          <thead>
            <tr>
              <Th>산업</Th>
              <Th>제품</Th>
              <Th align="right">판매 중</Th>
              <Th align="right">누적 매출</Th>
              <Th align="right">이번 달 생산</Th>
            </tr>
          </thead>
          <tbody>
            {INDUSTRY_IDS.filter((id) => company.products.some((product) => product.industry === id)).map((id) => {
              const products = company.products.filter((product) => product.industry === id);
              return (
                <tr key={id}>
                  <Td>{INDUSTRIES[id].icon} {INDUSTRIES[id].name}</Td>
                  <Td>{products.map((product) => product.name).join(', ')}</Td>
                  <Td align="right">{products.filter((product) => product.status === 'active').length}</Td>
                  <Td align="right">{moneyShort(products.reduce((total, product) => total + product.revenueTotal, 0))}</Td>
                  <Td align="right">{Math.round(products.reduce((total, product) => total + product.productionUnits, 0)).toLocaleString()}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Panel>

      <Suspense fallback={<PanelFallback label="글로벌 인수 시장" />}>
        <GlobalMarketPanel />
      </Suspense>

      <InfoNote tone="muted">
        각 플레이어는 자기 세이브에서 자기 기업을 경영합니다. 글로벌 인수 시장은 Google 로그인한 플레이어끼리 기업 지분을 사고파는 비동기 거래소입니다. 상대의 세이브를 직접 수정하지는 않습니다. 세이브는 로컬(SQLite 또는 브라우저)에 저장되며, 설정 화면에서 클라우드에도 보관할 수 있습니다.
      </InfoNote>
    </div>
  );
}

export function SettingsScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const saveSlot = useGameStore((state) => state.saveSlot);
  const loadSlot = useGameStore((state) => state.loadSlot);
  const deleteSlot = useGameStore((state) => state.deleteSlot);
  const refreshSlots = useGameStore((state) => state.refreshSlots);
  const slots = useGameStore((state) => state.slots);
  const saving = useGameStore((state) => state.saving);
  const abandonGame = useGameStore((state) => state.abandonGame);
  const showToast = useGameStore((state) => state.showToast);
  const adoptWorld = useGameStore((state) => state.adoptWorld);
  const [autoSave, setAutoSave] = useState(world.settings.autoSaveEnabled);
  const [everyDays, setEveryDays] = useState(world.settings.autoSaveEveryDays);
  const setSpeed = useGameStore((state) => state.setSpeed);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [confirmImport, setConfirmImport] = useState(false);

  useEffect(() => {
    void refreshSlots();
  }, [refreshSlots]);

  const slotMap = new Map(slots.map((slot) => [slot.slot, slot]));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="저장 방식" value={storageMode() === 'sqlite' ? 'SQLite' : '브라우저 저장소'} hint={storageMode() === 'sqlite' ? '사용자 데이터 폴더에 저장' : '미리보기 환경에서만 사용'} />
        <Stat label="게임 일자" value={formatDate(world.clock.day)} hint={`${world.stats.daysSimulated.toLocaleString()}일 시뮬레이션`} />
        <Stat label="저장 형식" value={`v${SAVE_VERSION}`} hint={`현재 ${world.saveVersion} · 하위 호환`} />
        <Stat label="최근 저장" value={world.lastSavedAt ? new Date(world.lastSavedAt).toLocaleTimeString('ko-KR') : '없음'} hint={saving ? '저장 중…' : '자동 저장 및 수동 저장'} />
      </div>

      <Suspense fallback={<PanelFallback label="클라우드 세이브" />}>
        <CloudSavesPanel />
      </Suspense>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Panel title="저장 슬롯" subtitle="자동 저장과 수동 슬롯 3개. 슬롯을 덮어쓰면 이전 데이터는 백업됩니다.">
          <div className="space-y-2">
            {SAVE_SLOTS.map((slot) => {
              const entry = slotMap.get(slot.id);
              return (
                <div key={slot.id} className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                        {slot.label}
                        {slot.id === 'autosave' && <Badge tone="muted">자동</Badge>}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        {entry ? `${entry.companyName} · ${formatDate(entry.day)} · ${moneyShort(entry.netWorth)}원` : '비어 있음'}
                      </div>
                      {entry && <div className="text-[10px] text-slate-600">{new Date(entry.savedAt).toLocaleString('ko-KR')} · {(entry.sizeBytes / 1024).toFixed(0)}KB</div>}
                    </div>
                    <div className="flex flex-wrap justify-end gap-1">
                      <Button size="sm" variant="secondary" onClick={() => void saveSlot(slot.id as SaveSlotId)} disabled={saving}>
                        저장
                      </Button>
                      <Button size="sm" variant="secondary" disabled={!entry} onClick={() => void loadSlot(slot.id)}>
                        불러오기
                      </Button>
                      <ConfirmButton size="sm" disabled={!entry} onConfirm={() => void deleteSlot(slot.id)}>
                        삭제
                      </ConfirmButton>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-2 border-t border-white/5 pt-3">
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                const result = await exportSave(world);
                showToast(result.message, result.ok ? 'success' : 'error');
              }}
            >
              세이브 내보내기
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                const text = await file.text();
                const result = await importSaveText(text);
                if (!result.ok) {
                  showToast(result.error, 'error');
                } else {
                  setConfirmImport(true);
                  adoptWorld(result.world);
                  showToast('세이브를 가져왔습니다. 자동 저장을 확인하세요.', 'success');
                }
                event.target.value = '';
              }}
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                if (storageMode() === 'sqlite') {
                  const result = await pickSaveFile();
                  if (!result.ok) {
                    if (!('canceled' in result)) showToast(result.error, 'error');
                    return;
                  }
                  adoptWorld(result.world);
                  showToast('세이브 파일을 불러왔습니다.', 'success');
                  return;
                }
                fileInput.current?.click();
              }}
            >
              세이브 가져오기
            </Button>
            {confirmImport && <Badge tone="positive">가져오기 완료</Badge>}
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
            저장 파일과 설정은 설치 폴더가 아니라 사용자 데이터 폴더에 보관됩니다. 무설치 버전도 동일합니다. 세이브를 덮어쓰기 전에 기존 데이터는 백업 폴더에 보존됩니다.
          </p>
        </Panel>

        <div className="space-y-4">
          <Panel title="자동 저장" subtitle="게임 일수 기준으로 자동 저장합니다.">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">자동 저장 사용</span>
              <button
                onClick={() => setAutoSave((value) => !value)}
                className={`relative h-5 w-10 rounded-full transition-colors ${autoSave ? 'bg-cyan-500' : 'bg-white/10'}`}
                aria-label="자동 저장 토글"
              >
                <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${autoSave ? 'left-5' : 'left-0.5'}`} />
              </button>
            </div>
            <Field label="저장 주기" className="mt-3">
              <SelectInput value={everyDays} onChange={(event) => setEveryDays(Number(event.target.value))}>
                {[1, 5, 10, 20, 30, 60].map((value) => (
                  <option key={value} value={value}>{value}일마다</option>
                ))}
              </SelectInput>
            </Field>
            <Button
              size="sm"
              className="mt-2 w-full"
              onClick={() => {
                const result = setAutoSaveSettings(world, autoSave, everyDays);
                showToast(result.message, result.ok ? 'success' : 'error');
              }}
            >
              설정 적용
            </Button>
            <div className="mt-2 text-[10px] text-slate-500">마지막 자동 저장: {world.stats.lastAutoSaveDay}일차</div>
          </Panel>

          <Panel title="게임 진행" subtitle="시간과 새 게임">
            <div className="flex flex-wrap gap-1">
              {SPEEDS.map((item) => (
                <Button
                  key={item.value}
                  size="sm"
                  variant={world.clock.speed === item.value ? 'primary' : 'secondary'}
                  onClick={() => setSpeed(item.value)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            <div className="mt-3 border-t border-white/5 pt-3">
              <InfoNote tone="warning">
                새 게임을 시작해도 기존 저장 데이터는 삭제되지 않습니다. 현재 진행 상황은 먼저 저장하세요.
              </InfoNote>
              <div className="mt-2 flex flex-wrap gap-2">
                <ConfirmButton
                  onConfirm={() => {
                    void saveSlot('autosave', true);
                    abandonGame();
                  }}
                  confirmLabel="새 게임 확인"
                >
                  새 게임 시작
                </ConfirmButton>
                <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>
                  화면 새로고침
                </Button>
              </div>
            </div>
          </Panel>

          <Panel title="게임 정보">
            <KeyValue label="플랫폼" value={window.corporateEmpire ? `Windows · Electron ${window.corporateEmpire.appVersion}` : '웹 미리보기'} />
            <KeyValue label="기업" value={company.name} />
            <KeyValue label="경과" value={`${world.stats.daysSimulated.toLocaleString()}일`} />
            <KeyValue label="시설 / 직원" value={`${world.stats.totalFacilities}개 / ${world.stats.totalEmployees.toLocaleString()}명`} />
            <KeyValue label="도시 발전도" value={`${world.stats.cityDevelopment}점`} />
            <KeyValue label="세이브 버전" value={`v${world.saveVersion}`} />
            <div className="mt-2 text-[10px] leading-relaxed text-slate-500">
              사용자 데이터: %APPDATA%\corporate-empire (Windows). 설치 폴더와 분리되어 업데이트 후에도 세이브가 보존됩니다.
            </div>
          </Panel>
        </div>
      </div>

      <Panel title="게임 규칙 요약" subtitle="경제 계산 기준">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <KeyValue label="하루 진행" value="1배속 3초" />
          <KeyValue label="월 결산" value="30일" />
          <KeyValue label="법인세율" value="22%" />
          <KeyValue label="초기 난이도" value={world.difficulty === 'easy' ? '이지' : world.difficulty === 'hard' ? '하드' : '노멀'} />
          <KeyValue label="파산 조건" value="120일+ 마이너스 현금" />
          <KeyValue label="IPO 최소 가치" value="3,000억원" />
          <KeyValue label="시설 최대 레벨" value="Lv.5" />
          <KeyValue label="경쟁사" value={`${world.companies.filter((item) => !item.isPlayer).length}곳`} />
        </div>
      </Panel>
    </div>
  );
}
