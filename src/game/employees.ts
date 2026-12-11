import type { Company, DepartmentId, Employee, RankId, WorldState } from '../types/game';
import { DEPARTMENT_META, RANKS } from './constants';
import { INDUSTRIES } from './data/industries';
import { randomPersonName } from './data/names';
import { clamp, makeId, rand, randInt, randRange } from './rng';

export function rankDef(rank: RankId) {
  return RANKS.find((item) => item.id === rank) ?? RANKS[0];
}

export function employeeSkillScore(employee: Employee): number {
  return employee.skill * 0.65 + Math.min(100, employee.experience * 3) * 0.35;
}

export function departmentEmployees(company: Company, department: DepartmentId): Employee[] {
  return company.employees.filter((employee) => employee.department === department);
}

/**
 * 0.2 ~ 1.5 effectiveness multiplier for a department.
 * It reacts to headcount, skill, satisfaction and experience.
 */
export function departmentEffect(company: Company, department: DepartmentId): number {
  const list = departmentEmployees(company, department);
  const ideal = DEPARTMENT_META[department].ideal;
  if (list.length === 0) return 0.22;

  const skill = list.reduce((total, employee) => total + employeeSkillScore(employee), 0) / list.length;
  const satisfaction = list.reduce((total, employee) => total + employee.satisfaction, 0) / list.length;
  const load = clamp(list.length / ideal, 0.5, 1.35);
  const executiveBonus = department === 'executive' ? 1.12 : 1;
  const strength = (0.35 + (skill / 100) * 0.8) * (0.7 + (satisfaction / 100) * 0.5) * load * executiveBonus;
  return clamp(strength, 0.2, 1.5);
}

export function companyEfficiency(company: Company): number {
  return clamp(departmentEffect(company, 'executive') * 0.6 + departmentEffect(company, 'strategy') * 0.4, 0.25, 1.4);
}

export function totalMonthlySalary(company: Company): number {
  return company.employees.reduce((total, employee) => total + employee.salaryMonthly, 0);
}

export function benefitsCostMonthly(company: Company): number {
  return totalMonthlySalary(company) * clamp(company.benefitsRate, 0, 0.35);
}

export function managementCapacity(company: Company): number {
  const hqLevels = company.facilities.filter((f) => f.type === 'hq' && f.constructionDaysLeft === 0).reduce((sum, f) => sum + f.level, 0);
  const officeLevels = company.facilities.filter((f) => f.type === 'office' && f.constructionDaysLeft === 0).reduce((sum, f) => sum + f.level, 0);
  return 30 + hqLevels * 30 + officeLevels * 20;
}

export function expectedSalary(company: Company, rank: RankId, skill: number): number {
  const base = rankDef(rank).baseSalary;
  const industryScale = INDUSTRIES[company.industry].salaryScale;
  return Math.round((base * (0.7 + (skill / 100) * 0.65) * industryScale) / 10_000) * 10_000;
}

export function hiringCost(employee: Employee): number {
  return Math.round(employee.salaryMonthly * 0.9);
}

export function makeEmployee(
  world: WorldState,
  company: Company,
  department: DepartmentId,
  options?: { rank?: RankId; skill?: number; name?: string },
): Employee {
  const rank = options?.rank ?? chooseRank(world);
  const skill = Math.round(options?.skill ?? randRange(world, 34, 78));
  const experience = Math.round(randRange(world, 0, 15));
  const salary = expectedSalary(company, rank, skill);
  return {
    id: makeId('emp'),
    name: options?.name ?? randomPersonName(() => rand(world)),
    rank,
    department,
    skill: clamp(skill, 20, 96),
    experience,
    salaryMonthly: salary,
    productivity: clamp(0.55 + skill / 160 + experience / 150, 0.5, 1.4),
    satisfaction: Math.round(randRange(world, 58, 80)),
    hiredDay: world.clock.day,
    executive: rank === 'executive',
  };
}

function chooseRank(world: WorldState): RankId {
  const roll = rand(world);
  if (roll < 0.4) return 'staff';
  if (roll < 0.7) return 'senior';
  if (roll < 0.89) return 'manager';
  if (roll < 0.96) return 'deputy';
  if (roll < 0.995) return 'director';
  return 'executive';
}

export function promoteRank(employee: Employee): RankId | null {
  const current = RANKS.find((rank) => rank.id === employee.rank);
  if (!current) return null;
  const next = RANKS[current.order + 1];
  return next ? next.id : null;
}

export function updateSatisfactionMonthly(company: Company, marketRate: number): void {
  const salaryTotal = totalMonthlySalary(company);
  if (salaryTotal <= 0) return;
  const weightByEmployee = (employee: Employee) => Math.max(1, employee.salaryMonthly);
  let weightedTarget = 0;
  let totalWeight = 0;
  for (const employee of company.employees) {
    const fair = expectedSalary(company, employee.rank, employee.skill);
    const ratio = employee.salaryMonthly / Math.max(1, fair);
    const target = clamp(
      48 + (ratio - 1) * 90 + company.benefitsRate * 120 + (company.cash > 0 ? 4 : -12) + marketRate,
      15,
      98,
    );
    weightedTarget += target * weightByEmployee(employee);
    totalWeight += weightByEmployee(employee);
  }
  const target = weightedTarget / Math.max(1, totalWeight);
  for (const employee of company.employees) {
    employee.satisfaction = clamp(employee.satisfaction + (target - employee.satisfaction) * 0.35, 10, 100);
    employee.productivity = clamp(0.5 + employee.skill / 160 + (employee.satisfaction - 50) / 220 + employee.experience / 260, 0.4, 1.45);
  }
}

export function rebalanceDepartment(company: Company, department: DepartmentId, targetHeadcount: number): void {
  void company;
  void department;
  void targetHeadcount;
}

export function hrSatisfactionDrift(company: Company, world: WorldState): number {
  const hrEffect = departmentEffect(company, 'hr');
  const inflationDrag = Math.max(0, world.economy.inflation - 2) * 1.2;
  return (hrEffect - 0.9) * 4 - inflationDrag;
}

export function payrollMonthly(company: Company): number {
  return totalMonthlySalary(company) + benefitsCostMonthly(company);
}

export function headcountByDepartment(company: Company): Record<DepartmentId, number> {
  const result = Object.fromEntries(Object.keys(DEPARTMENT_META).map((id) => [id, 0])) as Record<DepartmentId, number>;
  for (const employee of company.employees) result[employee.department] += 1;
  return result;
}

export function randomExecName(world: WorldState): string {
  return randomPersonName(() => rand(world));
}

export function aiHireBudget(world: WorldState, company: Company): number {
  return company.isPlayer ? 0 : Math.round(randInt(world, 1, 3));
}
