import { useEffect, useRef, useState } from 'react';
import type { FacilityType } from '../types/game';
import { useCurrentCompany, useGameStore, useWorld } from '../store/gameStore';
import { CityRenderer, type CitySelection } from './cityScene';
import { FACILITIES } from '../game/data/industries';
import { buildCompanyFacility, sellCompanyFacility, upgradeCompanyFacility } from '../game/actions';
import { cityDevelopmentIndex, facilityCounts, facilityBuildCost } from '../game/city';
import { totalMonthlyUpkeep } from '../game/finance';
import { moneyShort } from '../game/rng';
import { Badge, Button, ConfirmButton, InfoNote, Panel, Progress, Stat } from '../features/ui';

const FACILITY_ICONS: Record<FacilityType, string> = {
  hq: '🏛',
  factory: '🏭',
  lab: '🔬',
  logistics: '📦',
  office: '🏢',
  branch: '🌐',
};

export function CityScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const act = useGameStore((state) => state.act);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<CityRenderer | null>(null);
  const [selection, setSelection] = useState<CitySelection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buildType, setBuildType] = useState<FacilityType>('factory');

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    try {
      const renderer = new CityRenderer(container, (next) => setSelection(next));
      rendererRef.current = renderer;
      renderer.update(useGameStore.getState().engine!.world);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '3D 렌더러를 초기화할 수 없습니다.');
    }
    return () => {
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    rendererRef.current?.update(world);
  }, [world, world.clock.day, world.stats.cityDevelopment]);

  useEffect(() => {
    rendererRef.current?.setSelected(selection);
  }, [selection]);

  const selectedCompany = selection ? world.companies.find((item) => item.id === selection.companyId) : null;
  const selectedFacility = selectedCompany?.facilities.find((facility) => facility.id === selection?.facilityId) ?? null;
  const isPlayerFacility = !!selectedCompany?.isPlayer;
  const counts = facilityCounts(world);
  const playerBuildings = company.facilities.length;
  const constructions = world.companies.reduce((total, item) => total + item.facilities.filter((facility) => facility.constructionDaysLeft > 0).length, 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="도시 발전도" value={`${cityDevelopmentIndex(world)}점`} hint="전체 기업 시설 레벨 합산" tone="accent" />
        <Stat label="내 시설" value={`${playerBuildings}개`} hint={`월 유지비 ${moneyShort(totalMonthlyUpkeep(company))}원`} />
        <Stat label="도시 전체 건물" value={`${Object.values(counts).reduce((total, value) => total + value, 0)}개`} hint={`공장 ${counts.factory} · 연구소 ${counts.lab} · 지사 ${counts.branch}`} />
        <Stat label="건설 현장" value={`${constructions}곳`} hint="준공 시 생산 능력이 반영됩니다" tone={constructions > 0 ? 'warning' : 'default'} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <div className="overflow-hidden rounded-xl border border-white/5 bg-ink-900/80 shadow-panel">
          <div className="relative h-[560px] w-full">
            <div ref={containerRef} className="city-canvas absolute inset-0" />
            {error && (
              <div className="absolute inset-0 flex items-center justify-center bg-ink-950/90 p-6 text-center text-sm text-rose-300">
                {error}
                <br />
                3D 가속을 사용할 수 없는 환경입니다. 시설 관리는 목록에서 계속할 수 있습니다.
              </div>
            )}

            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3">
              <div className="pointer-events-auto rounded-lg border border-white/10 bg-ink-950/75 px-3 py-2 backdrop-blur">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-cyan-300">Corporate City</div>
                <div className="mt-0.5 text-[10px] text-slate-400">
                  드래그 회전 · 우클릭 이동 · 휠 확대
                </div>
              </div>
              <div className="pointer-events-auto flex flex-col gap-1">
                <div className="flex gap-1">
                  <CityButton onClick={() => rendererRef.current?.zoomBy(0.85)}>＋</CityButton>
                  <CityButton onClick={() => rendererRef.current?.zoomBy(1.18)}>−</CityButton>
                </div>
                <div className="flex gap-1">
                  <CityButton onClick={() => rendererRef.current?.rotateBy(-0.35)}>⟲</CityButton>
                  <CityButton onClick={() => rendererRef.current?.rotateBy(0.35)}>⟳</CityButton>
                </div>
                <CityButton onClick={() => rendererRef.current?.focusPlayer()}>내 본사</CityButton>
                <CityButton onClick={() => rendererRef.current?.resetView()}>초기화</CityButton>
              </div>
            </div>

            <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3">
              <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-ink-950/75 p-2 backdrop-blur">
                <span className="text-[10px] uppercase tracking-wide text-slate-500">기업</span>
                {world.companies.slice(0, 8).map((item) => (
                  <span key={item.id} className="flex items-center gap-1 text-[10px] text-slate-400">
                    <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: item.color }} />
                    {item.isPlayer ? `${item.name} (나)` : item.name}
                  </span>
                ))}
                <span className="ml-auto flex items-center gap-1 text-[10px] text-amber-300/80">
                  <span className="h-2 w-2 rounded-sm bg-amber-400/70" /> 건설 중
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <Panel
            title={selectedFacility ? selectedFacility.name : '건물을 선택하세요'}
            subtitle={
              selectedFacility && selectedCompany
                ? `${selectedCompany.name} · ${FACILITIES[selectedFacility.type].name} Lv.${selectedFacility.level}`
                : '도시의 건물을 클릭하면 상세 정보가 표시됩니다.'
            }
            actions={selectedFacility && <Badge tone={isPlayerFacility ? 'accent' : 'muted'}>{isPlayerFacility ? '내 시설' : '경쟁사'}</Badge>}
          >
            {selectedFacility && selectedCompany ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <InfoTile label="유형" value={FACILITIES[selectedFacility.type].name} />
                  <InfoTile label="레벨" value={`Lv.${selectedFacility.level}`} />
                  <InfoTile label="상태" value={selectedFacility.constructionDaysLeft > 0 ? `공사 중 (${selectedFacility.constructionDaysLeft}일)` : '가동 중'} />
                  <InfoTile label="월 유지비" value={`${moneyShort(FACILITIES[selectedFacility.type].upkeepMonthly * selectedFacility.level)}원`} />
                </div>
                <InfoNote>{FACILITIES[selectedFacility.type].effect}</InfoNote>
                {isPlayerFacility ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={selectedFacility.constructionDaysLeft > 0 || selectedFacility.level >= 5}
                      onClick={() => act((worldState) => upgradeCompanyFacility(worldState, selectedFacility.id))}
                    >
                      확장 (Lv.{Math.min(5, selectedFacility.level + 1)})
                    </Button>
                    {selectedFacility.type !== 'hq' && (
                      <ConfirmButton size="sm" onConfirm={() => act((worldState) => sellCompanyFacility(worldState, selectedFacility.id))}>
                        매각
                      </ConfirmButton>
                    )}
                  </div>
                ) : (
                  <div className="text-[11px] leading-relaxed text-slate-500">
                    {selectedCompany.name}의 시설입니다. 경쟁사의 생산 능력은 제품 가격과 시장 점유율에 영향을 줍니다.
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2 text-center text-xs text-slate-500">
                <div className="text-3xl opacity-40">🏙</div>
                <p>건물을 클릭해 시설 정보를 확인하고, 내 시설은 확장하거나 매각할 수 있습니다.</p>
                <p className="text-[10px] text-slate-600">건물 색상은 기업을 나타냅니다. 노란 테두리는 공사 중인 시설입니다.</p>
              </div>
            )}
          </Panel>

          <Panel title="시설 건설" subtitle="도시에 실제 건물로 표시되고 게임 수치에 반영됩니다.">
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(FACILITIES) as FacilityType[]).map((type) => {
                const owned = counts[type];
                const hqExists = type === 'hq' && company.facilities.some((facility) => facility.type === 'hq');
                return (
                  <button
                    key={type}
                    onClick={() => setBuildType(type)}
                    disabled={hqExists}
                    className={`rounded-md border p-2 text-left disabled:opacity-40 ${
                      buildType === type ? 'border-cyan-400/40 bg-cyan-500/[0.06]' : 'border-white/5 bg-white/[0.015] hover:border-white/15'
                    }`}
                  >
                    <div className="text-[11px] font-medium text-slate-200">
                      {FACILITY_ICONS[type]} {FACILITIES[type].name}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {moneyShort(FACILITIES[type].baseCost)}원 · 보유 {owned}개
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-2 rounded-md border border-white/5 bg-ink-950/40 p-2 text-[10px] leading-relaxed text-slate-500">
              <span className="text-slate-300">{FACILITIES[buildType].name}</span> · {FACILITIES[buildType].effect} · 건설 {FACILITIES[buildType].buildDays}일 · 월 유지비{' '}
              {moneyShort(FACILITIES[buildType].upkeepMonthly)}원
            </div>
            <Button
              className="mt-2 w-full"
              size="sm"
              disabled={company.facilities.some((facility) => facility.type === 'hq') && buildType === 'hq'}
              onClick={() => act((worldState) => buildCompanyFacility(worldState, buildType))}
            >
              {FACILITIES[buildType].name} 건설 ({moneyShort(facilityBuildCost(buildType))}원)
            </Button>
          </Panel>

          <Panel title="건설 현장" subtitle={`${constructions}곳 진행 중`}>
            {constructions === 0 ? (
              <p className="text-xs text-slate-500">진행 중인 공사가 없습니다.</p>
            ) : (
              <div className="space-y-2">
                {company.facilities
                  .filter((facility) => facility.constructionDaysLeft > 0)
                  .map((facility) => {
                    const def = FACILITIES[facility.type];
                    return (
                      <div key={facility.id}>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-300">{FACILITY_ICONS[facility.type]} {facility.name}</span>
                          <span className="text-amber-300/80">{facility.constructionDaysLeft}일</span>
                        </div>
                        <Progress value={1 - facility.constructionDaysLeft / def.buildDays} tone="warning" height="h-1" className="mt-1" />
                      </div>
                    );
                  })}
              </div>
            )}
            {world.companies.some((item) => !item.isPlayer && item.facilities.some((facility) => facility.constructionDaysLeft > 0)) && (
              <p className="mt-2 text-[10px] text-slate-600">경쟁사도 시설을 건설하고 있습니다.</p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function CityButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="min-w-[30px] rounded-md border border-white/10 bg-ink-950/80 px-2 py-1 text-[10px] text-slate-300 backdrop-blur hover:border-cyan-400/40 hover:text-cyan-200"
    >
      {children}
    </button>
  );
}

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-white/5 bg-white/[0.02] p-2">
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-0.5 text-[11px] font-medium text-slate-200">{value}</div>
    </div>
  );
}
