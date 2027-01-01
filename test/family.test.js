// 세대의 규칙: 태어나고, 자라고, 혼인하고, 늙고, 떠나며, 그 사이에 돈과 아이가 사라지지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage, run, step, totalMoney } from '../src/sim/village.js';
import { decide } from '../src/sim/decide.js';
import { die, watchWedding } from '../src/sim/family.js';
import { ageOf, bondOf, kinWord } from '../src/sim/bonds.js';
import { HOURS_PER_YEAR } from '../src/sim/config.js';
import { checkReasons } from './reasons.js';

const YEARS = 30;
const SEEDS = [1, 2, 3];
const living = (v) => v.residents.filter((r) => r.alive);
/** 조부모까지의 핏줄. 시뮬레이션의 친척 셈과 따로 센다 */
const blood = (v, id, depth = 2) => [id, ...(depth ? v.residents[id].parents.flatMap((p) => blood(v, p, depth - 1)) : [])];

for (const seed of SEEDS) {
  test(`${YEARS}년 동안 가족의 규칙이 지켜진다 (시드 ${seed})`, () => {
    const v = createVillage(seed);
    const money = totalMoney(v);
    const count = { births: 0, weddings: 0, deaths: 0, grown: 0, arrivals: 0 };
    let known = v.residents.length;
    const was = new Map();
    for (let h = 0; h < YEARS * HOURS_PER_YEAR; h++) {
      step(v);
      const where = `시드 ${seed}, ${v.day}일 ${v.hour}시`;
      const busy = v.wedding?.day === v.day || v.residents.some((r) => r.ill || r.grief);
      if (busy || v.day % 10 === 0) checkReasons(v);
      for (; known < v.residents.length; known++) {
        const r = v.residents[known];
        assert.equal(r.money + r.goods.grain + r.goods.wood + r.goods.food, 0, `${where}: 새로 온 사람이 돈이나 물건을 가지고 왔다`);
        if (!r.parents.length) { count.arrivals++; continue; }
        count.births++;
        const [mother, father] = r.parents.map((id) => v.residents[id]);
        assert.equal(mother.sex + father.sex, 'fm', `${where}: 부모`);
        assert.equal(mother.spouse, father.id, `${where}: 부모가 부부가 아니다`);
        assert.ok(ageOf(v, mother) >= 19 && ageOf(v, mother) <= 44, `${where}: 어머니가 ${ageOf(v, mother)}살`);
        assert.equal(r.home, mother.home, `${where}: 아기가 어머니와 떨어져 있다`);
      }
      if (v.hour !== 17) continue;
      assert.equal(totalMoney(v), money, `${where}: 돈의 총합이 달라졌다`);
      const people = living(v);
      assert.equal(new Set(people.map((r) => r.name)).size, people.length, `${where}: 이름이 같은 주민`);
      for (const r of v.residents) {
        const age = ageOf(v, r);
        const before = was.get(r.id);
        was.set(r.id, { alive: r.alive, spouse: r.spouse, job: r.job });
        if (!r.alive) {
          if (!before?.alive) continue;
          count.deaths++;
          assert.ok(['age', 'plague'].includes(r.cause), `${where}: ${r.name}의 죽음 ${r.cause}`);
          assert.ok(age >= 60, `${where}: ${r.name}이(가) ${age}살에 떠났다`);
          assert.equal(r.money, 0);
          assert.ok(!Object.keys(v.bonds).some((key) => key.split('-').includes(String(r.id))), `${where}: 떠난 사람과의 사이가 남아 있다`);
          continue;
        }
        assert.equal(r.job === null, age < 15, `${where}: ${age}살 ${r.name}의 일이 ${r.job}`);
        if (before && before.job === null && r.job) count.grown++;
        if (r.job === null) assert.ok(people.some((o) => o.home === r.home && o.job), `${where}: ${r.name}이(가) 어른 없이 산다`);
        if (r.spouse === null) continue;
        const mate = v.residents[r.spouse];
        if (!mate.alive) continue;
        assert.equal(mate.spouse, r.id, `${where}: 한쪽만 부부다`);
        assert.equal(mate.home, r.home, `${where}: 부부가 따로 산다`);
        if (!before || before.spouse === r.spouse) continue;
        count.weddings++;
        assert.ok(age >= 19 && r.sex !== mate.sex, `${where}: 혼인한 사람`);
        const line = blood(v, r.id);
        assert.ok(!blood(v, mate.id).some((id) => line.includes(id)), `${where}: 친척인 ${r.name}와(과) ${mate.name}이(가) 혼인했다`);
      }
    }
    assert.ok(count.births >= 4 && count.weddings >= 2 && count.deaths >= 2 && count.grown >= 2, `시드 ${seed}: 세대가 이어지지 않는다 ${JSON.stringify(count)}`);
  });
}

test('첫 아기는 첫 이레 안에 태어나고, 그 전에는 모두가 기다린다', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const v = createVillage(seed);
    assert.equal(living(v).length, 10);
    assert.equal(v.residents.filter((r) => r.expecting !== null).length, 1);
    run(v, 24 * 7);
    assert.ok(v.residents.slice(10).some((r) => r.parents.length && r.alive), `시드 ${seed}`);
  }
});

test('떠난 사람의 돈과 물건은 배우자와 자식이 1냥도 남김없이 나눠 갖는다', () => {
  const v = createVillage(1);
  const r = v.residents[2]; // 아내와 아들 둘이 있다
  const heirs = [3, 1, 4].map((id) => v.residents[id]);
  Object.assign(r, { money: 100, goods: { grain: 3, wood: 2, food: 5 } });
  const before = heirs.map((o) => o.money);
  const food = heirs.reduce((sum, o) => sum + o.goods.food, 0);
  const [money, market] = [totalMoney(v), v.market.money];
  die(v, r, 'age');
  assert.deepEqual(heirs.map((o, i) => o.money - before[i]).sort(), [33, 33, 34]);
  assert.equal(heirs.reduce((sum, o) => sum + o.goods.food, 0), food + 5);
  assert.deepEqual([totalMoney(v), v.market.money], [money, market]);
  assert.match(heirs[1].grief.who, /^아버지/);
});

test('가족이 없는 사람의 돈은 가장 가깝던 이웃에게 간다', () => {
  const v = createVillage(1);
  const [r, , , , , , , friend] = v.residents;
  for (const o of v.residents) if (o !== r) bondOf(v, r.id, o.id).score = o === friend ? 90 : 0;
  const had = friend.money + r.money;
  die(v, r, 'age');
  assert.equal(friend.money, had);
});

test('어른 없이 남은 아이는 가장 가까운 가족이 데려간다', () => {
  const v = createVillage(1);
  const kid = v.residents[6];
  for (const id of kid.parents) die(v, v.residents[id], 'age');
  const keeper = living(v).find((o) => o.job && o.home === kid.home);
  assert.match(kinWord(v, kid, keeper), /할머니|할아버지/);
});

test('데려다 기르던 어른이 혼인해 떠나도 아이는 혼자 남지 않는다', () => {
  const v = createVillage(1);
  const kid = v.residents[6];
  for (const id of kid.parents) die(v, v.residents[id], 'age');
  const keepers = living(v).filter((o) => o.job && o.home === kid.home);
  for (const o of keepers.slice(1)) die(v, o, 'age');
  const [keeper] = keepers;
  const mate = living(v).find((o) => o.job && o.sex !== keeper.sex && o.home !== kid.home && o.spouse === null);
  Object.assign(keeper, { spouse: null });
  v.wedding = { pair: [mate.id, keeper.id], day: v.day };
  v.hour = v.config.weddingHours[1];
  watchWedding(v);
  assert.ok(living(v).some((o) => o.job && o.home === kid.home));
});

test('식구가 마지막 곡식을 팔러 나가도, 죽을 쑤던 사람은 빈 그릇을 들지 않는다', () => {
  const v = createVillage(1);
  const a = living(v).find((o) => o.job && o.spouse !== null);
  const idle = { kind: 'rest', why: '', doing: '' };
  for (const o of v.residents) Object.assign(o, { task: idle, place: 'home', goods: { grain: 0, wood: 0, food: 0 } });
  const mate = v.residents[a.spouse];
  for (const [eater, seller] of [[a, mate], [mate, a]]) {
    Object.assign(seller, { job: 'farmer', money: 0, place: 'market', task: { kind: 'trade' }, goods: { grain: 2, wood: 0, food: 0 } });
    Object.assign(eater, { hunger: 80, place: 'home', task: { kind: 'eat', porridge: true } });
    step(v);
    assert.ok(eater.hunger < 80);
  }
});

test('이미 먹은 어른은 아직 못 먹은 아이의 밥을 먹지 않는다', () => {
  for (const fed of [true, false]) {
    const v = createVillage(1);
    const [parent, kid] = [v.residents[4], v.residents[6]];
    v.hour = 13;
    for (const o of v.residents) if (o.home === parent.home) Object.assign(o, { goods: { grain: 0, wood: 0, food: 0 }, ateToday: 0, hunger: 20 });
    Object.assign(parent, { hunger: 60, ateToday: 1, money: 0, place: 'home', goods: { grain: 0, wood: 0, food: 1 } });
    kid.ateToday = fed ? 1 : 0;
    assert.equal(decide(v, parent).kind === 'eat', fed);
  }
});

test('음식을 살 수 없어도 곡식이 있으면 죽을 쑤어 먹고, 한 그릇에 곡식 2개를 쓴다', () => {
  const v = createVillage(1);
  const r = v.residents[0]; // 혼자 산다
  for (const o of v.residents) Object.assign(o, { task: { kind: 'sleep' }, place: 'home', fatigue: 90, hunger: 10 });
  v.hour = 19;
  Object.assign(r, { money: 0, hunger: 80, fatigue: 30, task: { kind: 'rest' }, goods: { grain: 5, wood: 0, food: 0 } });
  r.task = decide(v, r);
  assert.equal(r.task.doing, '곡식으로 죽을 쑤어 먹는 중');
  step(v);
  assert.deepEqual([r.goods.grain, r.hunger < 80, r.ateToday], [3, true, 1]);
});
