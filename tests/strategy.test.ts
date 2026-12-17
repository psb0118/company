import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/game/founding';
import { GameEngine } from '../src/game/engine';
import { activeProducts } from '../src/game/market';
import { buildCompanyFacility, beginResearch, hireEmployees, setMarketingBudget, setProductPrice } from '../src/game/actions';
import { activeResearch } from '../src/game/research';
import { valuationOf, equityValue } from '../src/game/finance';
import type { FoundingConfig } from '../src/types/game';

const config: FoundingConfig = {
  companyName: '성장테스트',
  ceoName: '테스트',
  logoGlyph: '🚀',
  color: '#38bdf8',
  hqCity: '서울',
  industry: 'it',
  initialCapital: 10_000_000_000,
  description: '전략 테스트',
  strategy: 'growth',
  difficulty: 'normal',
};

describe('active player strategy', () => {
  it('grows revenue and product portfolio with investment', () => {
    const world = createNewGame(config);
    const engine = new GameEngine(world);
    const player = world.companies.find((company) => company.isPlayer)!;
    const startValuation = valuationOf(player, world);

    for (let month = 0; month < 48; month += 1) {
      for (let day = 0; day < 30; day += 1) {
        if (engine.isPlayerBankrupt()) break;
        engine.stepDay();
      }
      if (player.bankrupt) break;
      const revenue = player.lastMonthlyRevenue;
      setMarketingBudget(world, Math.max(50_000_000, Math.min(2_000_000_000, revenue * 0.06)));
      if (activeResearch(player).length < 1 && player.cash > 5_000_000_000) {
        beginResearch(world, month % 3 === 0 ? 'product' : month % 2 === 0 ? 'quality' : 'process', {
          productName: `테스트 제품 ${month}`,
          budget: 150_000_000,
        });
      }
      if (player.cash > 8_000_000_000 && player.facilities.filter((facility) => facility.type === 'factory').length < 4) {
        buildCompanyFacility(world, 'factory');
      }
      if (player.cash > 4_000_000_000 && player.employees.length < 40) {
        hireEmployees(world, 'production', 1);
        hireEmployees(world, 'sales', 1);
      }
      for (const product of activeProducts(player)) {
        if (product.price <= 0) continue;
        const target = Math.round(product.price * 1.01);
        setProductPrice(world, product.id, target);
      }
    }

    expect(player.bankrupt).toBe(false);
    expect(player.monthly.length).toBeGreaterThan(12);
    expect(activeProducts(player).length).toBeGreaterThan(1);
    expect(player.lastMonthlyRevenue).toBeGreaterThan(0);
    expect(valuationOf(player, world)).toBeGreaterThan(startValuation);
    expect(equityValue(player, world)).toBeGreaterThan(0);
    expect(Number.isFinite(valuationOf(player, world))).toBe(true);
  });
});
