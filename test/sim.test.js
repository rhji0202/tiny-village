// docs/PRODUCT.md의 자동 완료 기준. 기준을 낮추거나 시드를 골라 쓰지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createVillage, explain, run, step, totalMoney } from '../src/sim/village.js';
import { DEFAULT_CONFIG, HOURS_PER_YEAR } from '../src/sim/config.js';
import { buyOne, priceAt, sellOne } from '../src/sim/market.js';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const year = (seed, overrides) => run(createVillage(seed, overrides), HOURS_PER_YEAR);
const GOODS = ['grain', 'wood', 'food'];

test('같은 시드로 1년을 두 번 돌리면 마지막 상태가 완전히 같다', () => {
  for (const seed of [1, 7, 2024]) assert.equal(JSON.stringify(year(seed)), JSON.stringify(year(seed)));
});

test('시드가 다르면 마을 역사도 다르다', () => {
  // seed 값 자체는 빼고 견준다. 그래야 시드를 받아만 두고 쓰지 않는 버그가 드러난다
  const histories = SEEDS.slice(0, 5).map((seed) => JSON.stringify({ ...run(createVillage(seed), 24 * 30), seed: 0 }));
  assert.equal(new Set(histories).size, histories.length);
});

test('저장했다가 이어서 돌려도 같은 역사가 된다', () => {
  const half = JSON.parse(JSON.stringify(run(createVillage(3), 1000)));
  assert.equal(JSON.stringify(run(half, 1000)), JSON.stringify(run(createVillage(3), 2000)));
});

test('시드 30개로 1년: 매시간 돈이 보존되고 음수가 없고, 아무도 멈추거나 굶어 죽지 않는다', () => {
  for (const seed of SEEDS) {
    const v = createVillage(seed);
    const money = totalMoney(v);
    const still = v.residents.map(() => 0);
    for (let h = 1; h <= HOURS_PER_YEAR; h++) {
      const before = v.residents.map((r) => r.task.kind);
      step(v);
      const where = `시드 ${seed}, ${v.day}일 ${v.hour}시`;
      assert.equal(totalMoney(v), money, `${where}: 돈의 총합이 달라졌다`);
      assert.equal((v.day - 1) * 24 + v.hour, DEFAULT_CONFIG.startHour + h, `${where}: 시간이 1시간씩 흐르지 않았다`);
      const counts = [v.market.money, ...GOODS.map((g) => v.market.stock[g])];
      v.residents.forEach((r, i) => {
        counts.push(r.money, ...GOODS.map((g) => r.goods[g]));
        assert.ok(r.task.why && r.task.doing, `${where}: ${r.name}의 결정에 이유가 없다`);
        still[i] = r.task.kind === before[i] ? still[i] + 1 : 0;
        assert.ok(still[i] < 48, `${where}: ${r.name}이(가) 이틀째 "${explain(r)}"에 멈춰 있다`);
      });
      for (const n of counts) assert.ok(Number.isInteger(n) && n >= 0, `${where}: 돈이나 재고가 ${n}이 되었다`);
    }
    assert.deepEqual(v.residents.filter((r) => !r.alive).map((r) => r.name), [], `시드 ${seed}: 굶어 죽은 주민`);
  }
});

test('모든 주민이 매일 한 번 이상 먹고 잔다', () => {
  for (const seed of SEEDS) {
    // 상태의 missed 기록을 믿지 않고 밖에서 따로 센다
    const v = createVillage(seed);
    let seen = v.residents.map(() => new Set());
    const exceptions = [];
    for (let h = 0; h < HOURS_PER_YEAR; h++) {
      const day = v.day;
      const doing = v.residents.map((r) => [r.task.kind, r.hunger]);
      step(v);
      v.residents.forEach((r, i) => {
        if (doing[i][0] === 'eat' && r.hunger < doing[i][1]) seen[i].add('eat');
        if (doing[i][0] === 'sleep') seen[i].add('sleep');
      });
      if (v.day !== day) {
        v.residents.forEach((r, i) => {
          for (const what of ['eat', 'sleep']) if (!seen[i].has(what)) exceptions.push({ day, name: r.name, what });
        });
        seen = v.residents.map(() => new Set());
      }
    }
    assert.deepEqual(exceptions, [], `시드 ${seed}`);
    assert.deepEqual(v.missed, [], `시드 ${seed}: 마을의 기록`);
  }
});

test('곡식 생산량을 0으로 바꾸면 주민이 굶어 죽는다', () => {
  for (const seed of SEEDS) {
    const v = createVillage(seed, { grainPerHour: 0 });
    const money = totalMoney(v);
    run(v, HOURS_PER_YEAR);
    assert.equal(v.residents.filter((r) => r.alive).length, 0, `시드 ${seed}: 곡식 없이 살아남은 주민이 있다`);
    assert.equal(totalMoney(v), money, `시드 ${seed}: 죽은 주민의 돈이 사라졌다`);
  }
});

test('배고픔이 한계에 이른 채 정확히 3일이 지나면 죽는다', () => {
  const v = createVillage(1);
  const r = v.residents[0];
  for (const other of v.residents) Object.assign(other, { money: 0, goods: { grain: 0, wood: 0, food: 0 } });
  for (const g of GOODS) v.market.stock[g] = 0;
  Object.assign(v.config, { grainPerHour: 0, woodPerHour: 0, cookPerHour: 0 });
  while (r.hunger < 100) step(v);
  run(v, 71);
  assert.ok(r.alive);
  step(v);
  assert.ok(!r.alive);
});

test('물건값은 재고가 적으면 오르고 많으면 내린다', () => {
  for (const g of GOODS) {
    const { target, base, cap } = DEFAULT_CONFIG.goods[g];
    assert.equal(priceAt(DEFAULT_CONFIG, g, target), base);
    for (let s = 1; s <= cap; s++) assert.ok(priceAt(DEFAULT_CONFIG, g, s) <= priceAt(DEFAULT_CONFIG, g, s - 1));
    assert.ok(priceAt(DEFAULT_CONFIG, g, 0) > base && priceAt(DEFAULT_CONFIG, g, cap) < base);
  }
});

test('팔았다가 되사면 본전이고, 모든 선반이 차도 시장 금고는 바닥나지 않는다', () => {
  const v = createVillage(1);
  const r = v.residents[0];
  r.goods.grain = 50;
  const before = [r.money, v.market.money];
  for (let i = 0; i < 50; i++) assert.ok(sellOne(v, r, 'grain') > 0);
  for (let i = 0; i < 50; i++) assert.ok(buyOne(v, r, 'grain') > 0);
  assert.deepEqual([r.money, v.market.money], before);
  for (const g of GOODS) {
    r.goods[g] = 1000;
    while (sellOne(v, r, g));
    assert.equal(v.market.stock[g], v.config.goods[g].cap, `${g}: 금고가 먼저 바닥났다`);
  }
});

test('1년을 화면 없이 2초 안에 돌린다', () => {
  for (const seed of [1, 2, 3]) {
    const start = performance.now();
    year(seed);
    const ms = performance.now() - start;
    assert.ok(ms < 2000, `시드 ${seed}: ${ms.toFixed(0)}ms`);
  }
});

test('시뮬레이션은 현재 시각, Math.random, 화면을 쓰지 않는다', () => {
  const dir = new URL('../src/sim/', import.meta.url);
  for (const file of readdirSync(dir)) {
    const code = readFileSync(new URL(file, dir), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /Math\.random|\bDate\b|performance|\bdocument\b|\bwindow\b|crypto|\.\.\/ui/, file);
  }
});
