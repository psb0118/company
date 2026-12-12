import { useEffect, useMemo, useState } from 'react';
import type { DepartmentId, RankId, StrategyId } from '../../types/game';
import { useCurrentCompany, useGameStore, useWorld } from '../../store/gameStore';
import { INDUSTRIES } from '../../game/data/industries';
import { DEPARTMENT_META, RANKS, STRATEGY_META, INDUSTRY_IDS } from '../../game/constants';
import { companyRelativeShare } from '../../game/market';
import { departmentCost, hireEmployees, setEmployeeSalary, transferEmployee, promoteEmployee, fireEmployee, appointExecutive, setBenefitsRate, setDepartmentTarget, updateCompanyProfile, setStrategy, issueSharesAction, ipoAction, dividendAction } from '../../game/actions';
import { borrowingLimit, equityValue, loanInterestRate, monthlyBurden, sharePriceOf, valuationOf } from '../../game/finance';
import { departmentEffect, employeeSkillScore, expectedSalary, managementCapacity, headcountByDepartment } from '../../game/employees';
import { formatDate, moneyShort } from '../../game/rng';
import { Badge, Button, ConfirmButton, Empty, Field, InfoNote, KeyValue, Modal, Panel, Progress, SelectInput, Stat, Table, Td, TextArea, TextInput, Th } from '../ui';
import { MoneyTrendChart } from '../charts';

const rankName = (rank: RankId) => RANKS.find((item) => item.id === rank)?.name ?? rank;

export function CompanyScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const act = useGameStore((state) => state.act);
  const go = useGameStore((state) => state.go);
  const industry = INDUSTRIES[company.industry];
  const [name, setName] = useState(company.name);
  const [description, setDescription] = useState(company.description);
  const [glyph, setGlyph] = useState(company.logoGlyph);
  const [shareModal, setShareModal] = useState(false);
  const [shareRatio, setShareRatio] = useState(0.1);
  const valuation = valuationOf(company, world);
  const marketCap = sharePriceOf(company, world) * company.sharesOutstanding;
  const lastMonth = company.monthly[company.monthly.length - 1];

  useEffect(() => {
    setName(company.name);
    setDescription(company.description);
    setGlyph(company.logoGlyph);
  }, [company.id, company.name, company.description, company.logoGlyph]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="기업가치" value={`${moneyShort(valuation)}원`} hint={`자본총계 ${moneyShort(equityValue(company, world))}원`} tone="positive" />
        <Stat label="주가" value={`${Math.round(sharePriceOf(company, world)).toLocaleString()}원`} hint={`${(company.sharesOutstanding / 1e6).toFixed(0)}백만 주 발행`} />
        <Stat label="신용등급" value={company.creditRating} hint={`대출 한도 ${moneyShort(borrowingLimit(company, world))}원`} tone="accent" />
        <Stat label="직원 / 시설" value={`${company.employees.length}명 / ${company.facilities.length}개`} hint={`본사 ${company.hqCity} · ${formatDate(company.foundedDay)} 창업`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <Panel title="기업 개요" subtitle="기업명과 설명은 브랜드 및 시장 인식에 반영됩니다.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="기업명">
              <TextInput value={name} maxLength={30} onChange={(event) => setName(event.target.value)} />
            </Field>
            <Field label="로고 글리프">
              <TextInput value={glyph} maxLength={4} onChange={(event) => setGlyph(event.target.value)} />
            </Field>
            <Field label="기업 설명" className="sm:col-span-2">
              <TextArea value={description} maxLength={300} onChange={(event) => setDescription(event.target.value)} />
            </Field>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <InfoNote>상장 여부: {company.ipoDone ? '상장 기업' : '비상장 기업'} · 산업: {industry.name} · 설립일: {formatDate(company.foundedDay)}</InfoNote>
            <Button size="sm" onClick={() => act((worldState) => updateCompanyProfile(worldState, { name, description, logoGlyph: glyph }))}>
              기업 정보 저장
            </Button>
          </div>
        </Panel>

        <Panel title="주식과 자본" subtitle="IPO와 신주 발행으로 성장 자금을 조달합니다.">
          <div className="grid grid-cols-2 gap-x-4">
            <KeyValue label="발행 주식수" value={`${(company.sharesOutstanding / 1e6).toFixed(1)}백만`} />
            <KeyValue label="주가" value={`${Math.round(sharePriceOf(company, world)).toLocaleString()}원`} />
            <KeyValue label="시가총액" value={`${moneyShort(marketCap)}원`} />
            <KeyValue label="배당 성향" value={`${(company.dividendPayoutRate * 100).toFixed(0)}%`} />
            <KeyValue label="부채" value={`${moneyShort(company.debt)}원`} tone={company.debt > 0 ? 'warning' : 'default'} />
            <KeyValue label="이자율" value={`${(loanInterestRate(company, world) * 100).toFixed(2)}%`} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant={company.ipoDone ? 'secondary' : 'gold'} disabled={company.ipoDone} onClick={() => act((worldState) => ipoAction(worldState))}>
              {company.ipoDone ? '상장 완료' : 'IPO 신청'}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setShareModal(true)}>
              신주 발행
            </Button>
            <Button size="sm" variant="secondary" onClick={() => act((worldState) => dividendAction(worldState, company.dividendPayoutRate))}>
              배당 실시
            </Button>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
            IPO 최소 기업가치 3,000억원. 현재 {moneyShort(valuation)}원.
          </p>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1.3fr]">
        <Panel title="경영 전략" subtitle="전략은 제품 경쟁력과 조직 운영의 방향을 정합니다.">
          <div className="space-y-2">
            {(Object.keys(STRATEGY_META) as StrategyId[]).map((id) => {
              const item = STRATEGY_META[id];
              const selected = company.strategy === id;
              return (
                <button
                  key={id}
                  onClick={() => act((worldState) => setStrategy(worldState, id))}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                    selected ? 'border-cyan-400/50 bg-cyan-500/[0.07]' : 'border-white/5 bg-white/[0.02] hover:border-white/15'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200">{item.name}</span>
                    {selected && <Badge tone="accent">현재 전략</Badge>}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{item.description}</p>
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel title="기업 지표" subtitle="월간 손익과 재무 건전성">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="브랜드" value={company.brand.toFixed(1)} hint="마케팅으로 성장" />
            <Stat label="기술력" value={company.tech.toFixed(1)} hint={`특허 ${company.patents}건`} />
            <Stat label="평판" value={company.reputation.toFixed(0)} hint="품질과 사건의 영향" />
          </div>
          <div className="mt-3 rounded-lg border border-white/5 bg-ink-950/40 p-3">
            <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>월 고정 지출</span>
              <span className="tabular text-slate-300">{moneyShort(monthlyBurden(company, world))}원</span>
            </div>
            <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>최근 월 매출</span>
              <span className="tabular text-slate-300">{moneyShort(lastMonth?.revenue ?? 0)}원</span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>최근 월 순이익</span>
              <span className={`tabular ${(lastMonth?.netIncome ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{moneyShort(lastMonth?.netIncome ?? 0)}원</span>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => go('finance')}>재무제표</Button>
            <Button size="sm" variant="secondary" onClick={() => go('org')}>조직 관리</Button>
            <Button size="sm" variant="secondary" onClick={() => go('city')}>시설 보기</Button>
          </div>
        </Panel>
      </div>

      <Panel title="월간 실적 기록" subtitle="30일 단위 결산">
        {company.monthly.length === 0 ? (
          <Empty title="아직 결산 기록이 없습니다" hint="게임을 진행하면 30일마다 재무제표가 기록됩니다." />
        ) : (
          <div className="space-y-3">
            <MoneyTrendChart
              height={180}
              data={company.monthly.slice(-12).map((record) => ({
                label: record.label.replace('년 ', '.').replace('월', ''),
                revenue: Math.round(record.revenue),
                netIncome: Math.round(record.netIncome),
              }))}
              series={[
                { key: 'revenue', name: '매출', color: '#38bdf8' },
                { key: 'netIncome', name: '순이익', color: '#34d399' },
              ]}
            />
            <Table>
              <thead>
                <tr>
                  <Th>기간</Th>
                  <Th align="right">매출</Th>
                  <Th align="right">매출원가</Th>
                  <Th align="right">영업이익</Th>
                  <Th align="right">순이익</Th>
                  <Th align="right">자본</Th>
                  <Th align="right">점유율</Th>
                </tr>
              </thead>
              <tbody>
                {company.monthly.slice(-6).reverse().map((record) => (
                  <tr key={record.month}>
                    <Td>{record.label}</Td>
                    <Td align="right">{moneyShort(record.revenue)}</Td>
                    <Td align="right">{moneyShort(record.cogs)}</Td>
                    <Td align="right" className={record.operatingProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                      {moneyShort(record.operatingProfit)}
                    </Td>
                    <Td align="right" className={record.netIncome >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                      {moneyShort(record.netIncome)}
                    </Td>
                    <Td align="right">{moneyShort(record.equityEnd)}</Td>
                    <Td align="right">{(record.marketShare * 100).toFixed(3)}%</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Panel>

      {company.annual.length > 0 && (
        <Panel title="연간 결산" subtitle="회계연도 단위 성과">
          <Table>
            <thead>
              <tr>
                <Th>연도</Th>
                <Th align="right">연매출</Th>
                <Th align="right">영업이익</Th>
                <Th align="right">순이익</Th>
                <Th align="right">연말 현금</Th>
                <Th align="right">자본</Th>
                <Th align="right">점유율</Th>
              </tr>
            </thead>
            <tbody>
              {company.annual.slice().reverse().map((record) => (
                <tr key={record.year}>
                  <Td>{record.label}</Td>
                  <Td align="right">{moneyShort(record.revenue)}</Td>
                  <Td align="right" className={record.operatingProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'}>{moneyShort(record.operatingProfit)}</Td>
                  <Td align="right" className={record.netIncome >= 0 ? 'text-emerald-300' : 'text-rose-300'}>{moneyShort(record.netIncome)}</Td>
                  <Td align="right">{moneyShort(record.cash)}</Td>
                  <Td align="right">{moneyShort(record.equity)}</Td>
                  <Td align="right">{(record.marketShare * 100).toFixed(2)}%</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Panel>
      )}

      <Modal
        open={shareModal}
        onClose={() => setShareModal(false)}
        title="신주 발행"
        subtitle="주식 수를 늘려 자금을 조달합니다. 기존 주주 지분은 희석됩니다."
        footer={
          <>
            <Button variant="ghost" onClick={() => setShareModal(false)}>취소</Button>
            <Button
              onClick={() => {
                act((worldState) => issueSharesAction(worldState, shareRatio));
                setShareModal(false);
              }}
            >
              발행하기
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="발행 비율" hint="주가의 93%로 신주를 발행합니다.">
            <SelectInput value={shareRatio} onChange={(event) => setShareRatio(Number(event.target.value))}>
              <option value={0.05}>5%</option>
              <option value={0.1}>10%</option>
              <option value={0.2}>20%</option>
              <option value={0.3}>30%</option>
            </SelectInput>
          </Field>
          <InfoNote>
            예상 조달액 약 {moneyShort(sharePriceOf(company, world) * company.sharesOutstanding * shareRatio * 0.93)}원
          </InfoNote>
        </div>
      </Modal>
    </div>
  );
}

export function OrgScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const act = useGameStore((state) => state.act);
  const [department, setDepartment] = useState<DepartmentId>('production');
  const [count, setCount] = useState(1);
  const [filter, setFilter] = useState<DepartmentId | 'all'>('all');
  const [search, setSearch] = useState('');
  const [salaryTarget, setSalaryTarget] = useState<string | null>(null);
  const [salaryValue, setSalaryValue] = useState(0);
  const [benefits, setBenefits] = useState(company.benefitsRate);
  const capacity = managementCapacity(company);
  const payroll = company.employees.reduce((total, employee) => total + employee.salaryMonthly, 0);
  const avgSatisfaction = company.employees.length
    ? company.employees.reduce((total, employee) => total + employee.satisfaction, 0) / company.employees.length
    : 0;
  const avgSkill = company.employees.length ? company.employees.reduce((total, employee) => total + employeeSkillScore(employee), 0) / company.employees.length : 0;
  const filtered = useMemo(
    () =>
      company.employees
        .filter((employee) => (filter === 'all' ? true : employee.department === filter))
        .filter((employee) => employee.name.includes(search.trim()))
        .sort((a, b) => b.skill - a.skill),
    [company.employees, filter, search],
  );
  const targetEmployee = company.employees.find((employee) => employee.id === salaryTarget);
  const hireEstimate = expectedSalary(company, 'staff', 60) * count * 0.9;

  useEffect(() => setBenefits(company.benefitsRate), [company.benefitsRate]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="총 인원" value={`${company.employees.length}명`} hint={`관리 한도 ${capacity}명`} tone={company.employees.length >= capacity ? 'warning' : 'default'} />
        <Stat label="월 급여" value={`${moneyShort(payroll)}원`} hint={`복지 포함 ${moneyShort(payroll * (1 + company.benefitsRate))}원`} />
        <Stat label="평균 만족도" value={avgSatisfaction.toFixed(1)} hint="낮으면 생산성이 떨어집니다" tone={avgSatisfaction < 45 ? 'negative' : 'positive'} />
        <Stat label="평균 역량" value={avgSkill.toFixed(1)} hint="숙련도와 경력의 가중 평균" tone="accent" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[0.9fr_1.4fr]">
        <div className="space-y-4">
          <Panel title="채용" subtitle="채용 비용은 첫 달 급여의 90%입니다.">
            <div className="grid grid-cols-2 gap-2">
              <Field label="부서">
                <SelectInput value={department} onChange={(event) => setDepartment(event.target.value as DepartmentId)}>
                  {(Object.keys(DEPARTMENT_META) as DepartmentId[]).map((id) => (
                    <option key={id} value={id}>
                      {DEPARTMENT_META[id].name}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="인원">
                <SelectInput value={count} onChange={(event) => setCount(Number(event.target.value))}>
                  {[1, 2, 3, 5, 10].map((value) => (
                    <option key={value} value={value}>
                      {value}명
                    </option>
                  ))}
                </SelectInput>
              </Field>
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>예상 채용 비용</span>
              <span className="tabular text-slate-300">{moneyShort(hireEstimate)}원</span>
            </div>
            <Button className="mt-3 w-full" onClick={() => act((worldState) => hireEmployees(worldState, department, count))} disabled={company.employees.length >= capacity}>
              {company.employees.length >= capacity ? '관리 한도 초과 (본사/사무실 확장 필요)' : '직원 채용'}
            </Button>
          </Panel>

          <Panel title="복지 예산" subtitle="급여 대비 복지 비율이 높을수록 만족도가 상승합니다.">
            <div className="flex items-center gap-3">
              <input type="range" min={0} max={0.3} step={0.01} value={benefits} onChange={(event) => setBenefits(Number(event.target.value))} className="flex-1" />
              <span className="tabular w-12 text-right text-sm text-cyan-300">{(benefits * 100).toFixed(0)}%</span>
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>월 추가 비용</span>
              <span className="tabular text-slate-300">{moneyShort(payroll * benefits)}원</span>
            </div>
            <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={() => act((worldState) => setBenefitsRate(worldState, benefits))}>
              복지 설정 적용
            </Button>
          </Panel>

          <Panel title="조직 운영 안내">
            <ul className="space-y-1.5 text-[11px] leading-relaxed text-slate-500">
              <li>• 성과 평가는 직급, 능력, 만족도로 계산됩니다.</li>
              <li>• 만족도는 급여, 복지, 기업 재무 상태에 영향을 받습니다.</li>
              <li>• 부서별 인원이 목표보다 적으면 해당 기능의 효과가 떨어집니다.</li>
              <li>• 임원은 최대 4명까지 임명할 수 있습니다.</li>
            </ul>
          </Panel>
        </div>

        <Panel
          title="직원 명부"
          subtitle={`${filtered.length}명 표시 중`}
          actions={
            <div className="flex items-center gap-2">
              <TextInput placeholder="이름 검색" value={search} onChange={(event) => setSearch(event.target.value)} className="h-8 w-32 py-1 text-xs" />
              <SelectInput value={filter} onChange={(event) => setFilter(event.target.value as DepartmentId | 'all')} className="h-8 w-28 py-1 text-xs">
                <option value="all">전체 부서</option>
                {(Object.keys(DEPARTMENT_META) as DepartmentId[]).map((id) => (
                  <option key={id} value={id}>
                    {DEPARTMENT_META[id].name}
                  </option>
                ))}
              </SelectInput>
            </div>
          }
        >
          <div className="max-h-[560px] overflow-y-auto">
            <Table>
              <thead className="sticky top-0 z-10 bg-ink-900">
                <tr>
                  <Th>이름 / 직급</Th>
                  <Th>부서</Th>
                  <Th align="right">역량</Th>
                  <Th align="right">만족도</Th>
                  <Th align="right">월 급여</Th>
                  <Th align="right">관리</Th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((employee) => (
                  <tr key={employee.id}>
                    <Td>
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-200">{employee.name}</span>
                        {employee.executive && <Badge tone="gold">임원</Badge>}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {rankName(employee.rank)} · 경력 {employee.experience}년
                      </div>
                    </Td>
                    <Td>
                      <SelectInput
                        value={employee.department}
                        onChange={(event) => act((worldState) => transferEmployee(worldState, employee.id, event.target.value as DepartmentId))}
                        className="h-7 w-24 px-1 py-0 text-[11px]"
                      >
                        {(Object.keys(DEPARTMENT_META) as DepartmentId[]).map((id) => (
                          <option key={id} value={id}>
                            {DEPARTMENT_META[id].name}
                          </option>
                        ))}
                      </SelectInput>
                    </Td>
                    <Td align="right">
                      <div className="tabular">{employee.skill.toFixed(0)}</div>
                      <Progress value={employee.skill / 100} height="h-1" className="mt-1 w-16" />
                    </Td>
                    <Td align="right">
                      <span className={employee.satisfaction < 45 ? 'text-rose-300' : employee.satisfaction > 75 ? 'text-emerald-300' : ''}>
                        {employee.satisfaction.toFixed(0)}
                      </span>
                    </Td>
                    <Td align="right">{moneyShort(employee.salaryMonthly)}</Td>
                    <Td align="right">
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => act((worldState) => promoteEmployee(worldState, employee.id))}>
                          승진
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setSalaryTarget(employee.id);
                            setSalaryValue(employee.salaryMonthly);
                          }}
                        >
                          급여
                        </Button>
                        {!employee.executive && (
                          <Button size="sm" variant="ghost" onClick={() => act((worldState) => appointExecutive(worldState, employee.id))}>
                            임원
                          </Button>
                        )}
                        <ConfirmButton size="sm" onConfirm={() => act((worldState) => fireEmployee(worldState, employee.id))}>
                          해고
                        </ConfirmButton>
                      </div>
                    </Td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <Td colSpan={6}>
                      <div className="py-8 text-center text-xs text-slate-500">조건에 맞는 직원이 없습니다.</div>
                    </Td>
                  </tr>
                )}
              </tbody>
            </Table>
          </div>
        </Panel>
      </div>

      <Modal
        open={!!targetEmployee}
        onClose={() => setSalaryTarget(null)}
        title="급여 조정"
        subtitle={targetEmployee ? `${targetEmployee.name} · ${rankName(targetEmployee.rank)}` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSalaryTarget(null)}>취소</Button>
            <Button
              onClick={() => {
                if (!targetEmployee) return;
                act((worldState) => setEmployeeSalary(worldState, targetEmployee.id, salaryValue));
                setSalaryTarget(null);
              }}
            >
              적용
            </Button>
          </>
        }
      >
        {targetEmployee && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 text-xs text-slate-500">
              <div>현재 급여<div className="tabular text-base text-slate-200">{moneyShort(targetEmployee.salaryMonthly)}원</div></div>
              <div>시장 적정가<div className="tabular text-base text-slate-200">{moneyShort(expectedSalary(company, targetEmployee.rank, targetEmployee.skill))}원</div></div>
            </div>
            <Field label="새 급여 (원)" hint="적정가의 55%~220% 범위">
              <TextInput type="number" step={100000} value={salaryValue} onChange={(event) => setSalaryValue(Number(event.target.value))} />
            </Field>
            <div className="flex gap-2">
              {[0.9, 1, 1.1, 1.2].map((multiplier) => (
                <Button
                  key={multiplier}
                  size="sm"
                  variant="secondary"
                  onClick={() => setSalaryValue(Math.round(expectedSalary(company, targetEmployee.rank, targetEmployee.skill) * multiplier))}
                >
                  {multiplier === 1 ? '적정가' : `${(multiplier * 100).toFixed(0)}%`}
                </Button>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function DepartmentsScreen() {
  const world = useWorld();
  const { company } = useCurrentCompany();
  const act = useGameStore((state) => state.act);
  const headcounts = headcountByDepartment(company);
  const deptIds = Object.keys(DEPARTMENT_META) as DepartmentId[];
  const descriptions: Record<DepartmentId, string> = {
    executive: '전사 의사결정과 조직 효율을 높입니다.',
    hr: '직원 만족도와 복지 효율을 관리합니다.',
    rnd: '연구 속도와 기술 습득을 높입니다.',
    production: '생산 능력과 가동 효율을 높입니다.',
    marketing: '브랜드 성장 속도를 높입니다.',
    sales: '시장 수요와 유통 경쟁력을 높입니다.',
    finance: '대출 금리를 낮추고 신용을 관리합니다.',
    strategy: '시장 진입과 유통 전략을 지원합니다.',
    logistics: '원가와 재고 한도를 개선합니다.',
  };
  return (
    <div className="space-y-4">
      <InfoNote>
        부서의 효과는 인원수, 역량, 만족도로 결정됩니다. 목표 인원을 정하고 부족한 부서를 보강하세요. 관리 한도는 본사와 사무실로 늘릴 수 있습니다.
      </InfoNote>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {deptIds.map((department) => {
          const meta = DEPARTMENT_META[department];
          const effect = departmentEffect(company, department);
          const members = company.employees.filter((employee) => employee.department === department);
          const avgSkill = members.length ? members.reduce((total, employee) => total + employeeSkillScore(employee), 0) / members.length : 0;
          const target = company.departmentTargets?.[department] ?? meta.ideal;
          return (
            <Panel key={department} title={`${meta.icon} ${meta.name}`} subtitle={descriptions[department]}>
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-slate-500">조직 효과</div>
                  <div className={`tabular text-2xl font-semibold ${effect > 0.9 ? 'text-emerald-300' : effect > 0.6 ? 'text-cyan-300' : 'text-amber-300'}`}>
                    {(effect * 100).toFixed(0)}%
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-500">
                  <div>인원 {members.length} / 목표 {target}명</div>
                  <div>월 급여 {moneyShort(departmentCost(world, department))}원</div>
                  <div>평균 역량 {avgSkill.toFixed(0)}</div>
                </div>
              </div>
              <Progress value={Math.min(1, effect / 1.5)} tone={effect > 0.9 ? 'positive' : 'accent'} className="mt-3" />
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => act((worldState) => setDepartmentTarget(worldState, department, target - 1))}>
                  목표 −
                </Button>
                <Button size="sm" variant="secondary" onClick={() => act((worldState) => setDepartmentTarget(worldState, department, target + 1))}>
                  목표 +
                </Button>
                <Button size="sm" onClick={() => act((worldState) => hireEmployees(worldState, department, 1))}>
                  +1명 채용
                </Button>
              </div>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
