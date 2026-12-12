import { useMemo, useState } from 'react';
import type { Difficulty, FoundingConfig, IndustryId, StrategyId } from '../types/game';
import { INDUSTRIES } from '../game/data/industries';
import { INDUSTRY_IDS, STRATEGY_META } from '../game/constants';
import { COMPANY_COLORS, LOGO_GLYPHS, CITIES_KR } from '../game/data/names';
import { useGameStore } from '../store/gameStore';
import { formatDate, moneyShort } from '../game/rng';
import { Badge, Button, Field, InfoNote, Panel, SelectInput, TextArea, TextInput } from './ui';
import { AccountBadge } from './AccountBadge';

const CAPITAL_OPTIONS = [
  { value: 5_000_000_000, label: '50억원', hint: '도전 모드' },
  { value: 10_000_000_000, label: '100억원', hint: '표준' },
  { value: 20_000_000_000, label: '200억원', hint: '여유 있는 출발 (공장 포함)' },
  { value: 50_000_000_000, label: '500억원', hint: '대기업 계열사 (물류센터 포함)' },
];

const DIFFICULTIES: Array<{ id: Difficulty; label: string; hint: string }> = [
  { id: 'easy', label: '이지', hint: '경쟁사 규모 60%' },
  { id: 'normal', label: '노멀', hint: '표준 균형' },
  { id: 'hard', label: '하드', hint: '경쟁사 규모 145%' },
];

export function FoundingScreen() {
  const startGame = useGameStore((state) => state.startGame);
  const loadSlot = useGameStore((state) => state.loadSlot);
  const slots = useGameStore((state) => state.slots);
  const loading = useGameStore((state) => state.loading);
  const [companyName, setCompanyName] = useState('노바테크');
  const [ceoName, setCeoName] = useState('김민준');
  const [industry, setIndustry] = useState<IndustryId>('it');
  const [capital, setCapital] = useState(10_000_000_000);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [strategy, setStrategy] = useState<StrategyId>('growth');
  const [glyph, setGlyph] = useState('🚀');
  const [color, setColor] = useState(COMPANY_COLORS[0]);
  const [city, setCity] = useState('서울');
  const [description, setDescription] = useState('기술로 세상을 바꾸는 기업을 만든다.');
  const [error, setError] = useState<string | null>(null);

  const availableSaves = useMemo(() => slots.slice(0, 4), [slots]);
  const industryDef = INDUSTRIES[industry];

  function submit() {
    if (companyName.trim().length < 2) {
      setError('기업명은 2자 이상 입력하세요.');
      return;
    }
    setError(null);
    const config: FoundingConfig = {
      companyName: companyName.trim(),
      ceoName: ceoName.trim() || '대표이사',
      logoGlyph: glyph,
      color,
      hqCity: city,
      industry,
      initialCapital: capital,
      description,
      strategy,
      difficulty,
    };
    startGame(config);
  }

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-6xl px-5 py-8">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.4em] text-cyan-400">Corporate Empire</div>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-100">
              창업 <span className="text-shadow-glow text-cyan-300">시작하기</span>
            </h1>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-400">
              작은 스타트업에서 세계적인 기업으로. 시장을 읽고, 사람을 움직이고, 기술에 투자하세요. 모든 결정이 실제 재무제표와 도시 풍경에 반영됩니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Badge tone="accent">싱글플레이</Badge>
            <Badge tone="muted">v1.0</Badge>
            <AccountBadge />
          </div>
        </header>

        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <div className="space-y-4">
            <Panel title="1. 기업 기본 정보" subtitle="기업의 정체성은 브랜드와 시장 인식에 영향을 줍니다.">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="기업명">
                  <TextInput value={companyName} maxLength={30} onChange={(event) => setCompanyName(event.target.value)} placeholder="예: 노바테크" />
                </Field>
                <Field label="대표이사">
                  <TextInput value={ceoName} maxLength={20} onChange={(event) => setCeoName(event.target.value)} placeholder="대표자 이름" />
                </Field>
                <Field label="본사 위치">
                  <SelectInput value={city} onChange={(event) => setCity(event.target.value)}>
                    {CITIES_KR.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
                <Field label="기업 설명">
                  <TextInput value={description} maxLength={120} onChange={(event) => setDescription(event.target.value)} />
                </Field>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="로고">
                  <div className="flex flex-wrap gap-1.5">
                    {LOGO_GLYPHS.map((item) => (
                      <button
                        key={item}
                        onClick={() => setGlyph(item)}
                        className={`flex h-8 w-8 items-center justify-center rounded border text-base ${
                          glyph === item ? 'border-cyan-400/70 bg-cyan-500/10' : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                        }`}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="기업 색상" hint="도시와 차트에서 기업을 식별하는 색상입니다.">
                  <div className="flex flex-wrap gap-1.5">
                    {COMPANY_COLORS.map((item) => (
                      <button
                        key={item}
                        onClick={() => setColor(item)}
                        style={{ backgroundColor: item }}
                        className={`h-7 w-7 rounded-full border-2 ${color === item ? 'border-white' : 'border-transparent opacity-70 hover:opacity-100'}`}
                        aria-label={`색상 ${item}`}
                      />
                    ))}
                  </div>
                </Field>
              </div>
            </Panel>

            <Panel title="2. 산업 분야" subtitle="산업마다 시장 규모, 진입 장벽, 수익성이 다릅니다.">
              <div className="grid gap-2 sm:grid-cols-2">
                {INDUSTRY_IDS.map((id) => {
                  const item = INDUSTRIES[id];
                  const selected = industry === id;
                  return (
                    <button
                      key={id}
                      onClick={() => setIndustry(id)}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        selected ? 'border-cyan-400/50 bg-cyan-500/[0.07]' : 'border-white/5 bg-white/[0.02] hover:border-white/15'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-2 text-sm font-medium text-slate-200">
                          <span>{item.icon}</span>
                          {item.name}
                        </span>
                        {selected && <span className="text-[10px] text-cyan-300">선택</span>}
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-500">{item.description}</p>
                      <div className="mt-2 flex flex-wrap gap-1 text-[10px] text-slate-500">
                        <span className="rounded bg-white/5 px-1.5 py-0.5">시장 {moneyShort(item.marketSize)}원</span>
                        <span className="rounded bg-white/5 px-1.5 py-0.5">기준가 {moneyShort(item.referencePrice)}원</span>
                        <span className="rounded bg-white/5 px-1.5 py-0.5">
                          진입장벽 {item.entryBarrier === 'high' ? '높음' : item.entryBarrier === 'medium' ? '보통' : '낮음'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <div className="rounded-md border border-white/5 bg-ink-950/40 p-2.5">
                  <div className="text-[10px] uppercase tracking-wide text-slate-500">시장 규모</div>
                  <div className="tabular mt-0.5 text-sm font-semibold text-slate-200">{moneyShort(industryDef.marketSize)}원</div>
                </div>
                <div className="rounded-md border border-white/5 bg-ink-950/40 p-2.5">
                  <div className="text-[10px] uppercase tracking-wide text-slate-500">성장 민감도</div>
                  <div className="tabular mt-0.5 text-sm font-semibold text-slate-200">{industryDef.growthBeta.toFixed(2)}x</div>
                </div>
                <div className="rounded-md border border-white/5 bg-ink-950/40 p-2.5">
                  <div className="text-[10px] uppercase tracking-wide text-slate-500">평균 마진</div>
                  <div className="tabular mt-0.5 text-sm font-semibold text-slate-200">{((1 - industryDef.unitCostRatio) * 100).toFixed(0)}%</div>
                </div>
              </div>
            </Panel>

            <Panel title="3. 자본금과 난이도" subtitle="초기 자본은 시설 투자와 운전자금으로 사용됩니다.">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 block text-xs font-medium text-slate-400">초기 자본금</div>
                  <div className="grid grid-cols-2 gap-2">
                    {CAPITAL_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        onClick={() => setCapital(option.value)}
                        className={`rounded-md border px-2.5 py-2 text-left ${
                          capital === option.value ? 'border-cyan-400/50 bg-cyan-500/[0.08]' : 'border-white/10 bg-white/[0.02] hover:border-white/20'
                        }`}
                      >
                        <div className="text-sm font-semibold text-slate-200">{option.label}</div>
                        <div className="text-[10px] text-slate-500">{option.hint}</div>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1 block text-xs font-medium text-slate-400">난이도</div>
                  <div className="grid gap-1.5">
                    {DIFFICULTIES.map((item) => (
                      <button
                        key={item.id}
                        onClick={() => setDifficulty(item.id)}
                        className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-left ${
                          difficulty === item.id ? 'border-cyan-400/50 bg-cyan-500/[0.08]' : 'border-white/10 bg-white/[0.02] hover:border-white/20'
                        }`}
                      >
                        <span className="text-xs font-medium text-slate-200">{item.label}</span>
                        <span className="text-[10px] text-slate-500">{item.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-3">
                <div className="mb-1 block text-xs font-medium text-slate-400">경영 전략</div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {(Object.keys(STRATEGY_META) as StrategyId[]).map((id) => {
                    const item = STRATEGY_META[id];
                    return (
                      <button
                        key={id}
                        onClick={() => setStrategy(id)}
                        className={`rounded-md border px-2.5 py-2 text-left ${
                          strategy === id ? 'border-cyan-400/40 bg-cyan-500/[0.06]' : 'border-white/5 bg-white/[0.015] hover:border-white/15'
                        }`}
                      >
                        <div className="text-xs font-medium text-slate-200">{item.name}</div>
                        <div className="text-[10px] leading-snug text-slate-500">{item.description}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
              {error && <div className="mt-3 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</div>}
              <div className="mt-4 flex items-center justify-between gap-3">
                <InfoNote>
                  본사와 초기 직원 {capital >= 20_000_000_000 ? 16 : 12}명, 기본 제품 1개로 시작합니다.
                </InfoNote>
                <Button size="md" onClick={submit} className="shrink-0 whitespace-nowrap">
                  창업하기 →
                </Button>
              </div>
            </Panel>
          </div>

          <div className="space-y-4">
            <Panel title="이어서 플레이" subtitle="저장된 세이브를 불러옵니다.">
              {availableSaves.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/10 px-3 py-8 text-center text-xs text-slate-500">
                  저장된 게임이 없습니다.
                  <br />
                  새로운 기업을 창업해 보세요.
                </div>
              ) : (
                <div className="space-y-2">
                  {availableSaves.map((slot) => (
                    <div key={slot.slot} className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-slate-200">{slot.companyName}</div>
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            {formatDate(slot.day)} · 기업가치 {moneyShort(slot.netWorth)}원
                          </div>
                        </div>
                        <Badge tone={slot.slot === 'autosave' ? 'muted' : 'accent'}>{slot.slot === 'autosave' ? '자동' : slot.label}</Badge>
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-[10px] text-slate-600">{new Date(slot.savedAt).toLocaleString('ko-KR')}</span>
                        <Button size="sm" onClick={() => void loadSlot(slot.slot)} disabled={loading}>
                          {loading ? '불러오는 중…' : '불러오기'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel title="게임 안내">
              <ul className="space-y-2 text-[11px] leading-relaxed text-slate-400">
                <li>• 하루 단위로 생산·판매·비용이 정산되고, 30일마다 재무제표가 마감됩니다.</li>
                <li>• 제품 가격, 품질, 브랜드, 경쟁상황이 수요를 결정합니다.</li>
                <li>• 공장과 연구소는 도시에 실제로 나타나며 생산·연구 능력을 높입니다.</li>
                <li>• 경쟁사 6곳이 독자적으로 가격, R&D, M&A를 결정합니다.</li>
                <li>• 현금이 90일 이상 마이너스로 누적되면 파산 위험이 커집니다.</li>
              </ul>
            </Panel>

            <Panel title="세계 시장 스냅샷">
              <div className="space-y-2">
                {INDUSTRY_IDS.slice(0, 5).map((id) => {
                  const def = INDUSTRIES[id];
                  return (
                    <div key={id} className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1.5 text-slate-400">
                        <span>{def.icon}</span>
                        {def.name}
                      </span>
                      <span className="tabular text-slate-500">{moneyShort(def.marketSize)}원</span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 border-t border-white/5 pt-2 text-[10px] text-slate-600">
                시작 시점: 2026년 1월 · 기준금리 3.25% · 소비자심리 58
              </div>
            </Panel>
          </div>
        </div>
      </div>
    </div>
  );
}

