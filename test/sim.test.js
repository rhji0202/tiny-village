// docs/PRODUCT.md의 자동 완료 기준. 기준을 낮추거나 시드를 골라 쓰지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createVillage, explain, run, step, totalMoney } from '../src/sim/village.js';
import { decide } from '../src/sim/decide.js';
import { bondOf, friendsOf } from '../src/sim/bonds.js';
import { openQuestions } from '../src/sim/story.js';
import { DEFAULT_CONFIG, HOURS_PER_YEAR } from '../src/sim/config.js';
import { buyOne, buyPrice, priceAt, sellOne, sellPrice } from '../src/sim/market.js';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const year = (seed, overrides) => run(createVillage(seed, overrides), HOURS_PER_YEAR);
const GOODS = ['grain', 'wood', 'food'];

test('같은 시드로 1년을 두 번 돌리면 마지막 상태가 완전히 같다', () => {
  for (const seed of [1, 7, 2024]) assert.equal(JSON.stringify(year(seed)), JSON.stringify(year(seed)));
});

test('시드가 다르면 마을 역사도 다르다', () => {
  // seed 값 자체는 빼고 견준다. 그래야 시드를 받아만 두고 쓰지 않는 버그가 드러난다
  const histories = [...SEEDS, 2024, 2 ** 31, 2 ** 32 + 1, -1].map((seed) => JSON.stringify({ ...run(createVillage(seed), 24 * 10), seed: 0 }));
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

/** 마을의 기록(missed)을 믿지 않고, 못 먹거나 못 잔 날을 밖에서 따로 센다 */
function watchDays(v, hours) {
  let seen = v.residents.map(() => new Set());
  const missed = [];
  for (let h = 0; h < hours; h++) {
    const { day } = v;
    const before = v.residents.map((r) => ({ kind: r.task.kind, hunger: r.hunger, fatigue: r.fatigue }));
    step(v);
    v.residents.forEach((r, i) => {
      // 잔치 음식도 끼니다. 집에서 먹을 때처럼 배고픔이 실제로 줄어야만 먹은 것으로 친다
      if (['eat', 'feast'].includes(before[i].kind) && r.hunger < before[i].hunger) seen[i].add('eat');
      if (before[i].kind === 'sleep' && r.fatigue <= before[i].fatigue) seen[i].add('sleep');
    });
    if (v.day === day) continue;
    for (const r of v.residents) {
      for (const what of ['eat', 'sleep']) if (r.alive && !seen[r.id].has(what)) missed.push({ day, who: r.id, what });
    }
    seen = v.residents.map(() => new Set());
  }
  return missed;
}

test('모든 주민이 매일 한 번 이상 먹고 잔다', () => {
  for (const seed of SEEDS) {
    const v = createVillage(seed);
    assert.deepEqual(watchDays(v, HOURS_PER_YEAR), [], `시드 ${seed}`);
    assert.deepEqual(v.missed, [], `시드 ${seed}: 마을의 기록`);
  }
});

test('먹지 못하거나 자지 못한 날은 이유와 함께 빠짐없이 기록된다', () => {
  const hungry = createVillage(1, { grainPerHour: 0 });
  const sleepless = createVillage(1, { fatigueAwake: 0, fatigueWork: 0, startFatigue: [0, 0] });
  for (const [v, what] of [[hungry, 'eat'], [sleepless, 'sleep']]) {
    const counted = watchDays(v, 24 * 60);
    assert.ok(counted.some((m) => m.what === what));
    assert.deepEqual(v.missed.map(({ day, who, what }) => ({ day, who, what })), counted);
    for (const m of v.missed) assert.match(m.why, what === 'eat' ? /배가|음식|곡식/ : /./, `${m.day}일: 이유가 맞지 않는다`);
  }
});

// 이유 문장마다 그 말이 참이 되는 조건. 여기 없는 문장이 나오면 실패한다.
const TRUE_WHEN = [
  [/^돈이 넉넉해서/, (v, r) => r.dayOff && r.money >= r.comfort],
  [/^하루 쉬기로 마음먹어서/, (v, r) => r.dayOff && r.money < r.comfort && r.money >= r.comfort * 0.8],
  [/^남은 돈이 얼마 없어서/, (v, r) => r.money < 3 * buyPrice(v, 'food')],
  [/^(\d+)냥을 모으고 싶어서/, (v, r, m) => r.money < Number(m[1])],
  [/^조금 더 모아 두고 싶어서/, (v, r) => r.money >= r.comfort * 0.8 && (r.task.to ?? r.place) === WORKPLACE[r.job]],
  [/^(곡식|장작|음식)값이 올라/, (v, r, m) => sellPrice(v, good(m[1])) > v.config.goods[good(m[1])].base],
  [/^시장에 (곡식|장작|음식)[이가] 넉넉하지 않아서/, (v, r, m) => v.market.stock[good(m[1])] < v.config.goods[good(m[1])].target],
  [/^시장에 (곡식|장작|음식)[이가] 거의 없어서/, (v, r, m) => v.market.stock[good(m[1])] < 5],
  [/^시장에 (곡식|장작)[이가] 동나/, (v, r, m) => r.job === 'cook' && v.market.stock[good(m[1])] < 2],
  [/^재료 살 돈이 모자라서/, (v, r) => r.job === 'cook' && r.money < 2 * buyPrice(v, 'grain') + buyPrice(v, 'wood')],
  [/^재료값이 비싸/, (v) => 2 * buyPrice(v, 'grain') + buyPrice(v, 'wood') >= 2 * sellPrice(v, 'food')],
  [/^요리할 (곡식|장작)[이가] 떨어져서/, (v, r, m) => r.job === 'cook' && r.goods[good(m[1])] < 2],
  [/^창고에 (곡식|장작|음식) (\d+)개/, (v, r, m) => r.goods[good(m[1])] === Number(m[2])],
  [/^(곡식|장작|음식) (\d+)개를/, (v, r, m) => r.goods[good(m[1])] >= Number(m[2]) && (!/값이 좋을 때/.test(r.task.why) || sellPrice(v, good(m[1])) > v.config.goods[good(m[1])].base * 1.25)],
  [/^음식 살 돈을 마련하려고/, (v, r) => r.goods.food === 0 && r.money < buyPrice(v, 'food')],
  [/^배가 몹시 고픈데 집에 음식이 없어서/, (v, r) => r.goods.food === 0 && r.hunger >= 75],
  [/^배가 고픈데 집에 음식이 없어서/, (v, r) => r.goods.food === 0 && r.hunger >= 50],
  [/^배가 너무 고파서/, (v, r) => r.goods.food > 0 && r.hunger >= 75],
  [/^배가 고프지만 시장에 음식이 없어서/, (v, r) => v.market.stock.food === 0 && r.goods.food === 0 && r.hunger >= 50],
  [/^배가 고프지만 음식 살 돈이 없어서/, (v, r) => r.money < buyPrice(v, 'food') && r.goods.food === 0 && r.hunger >= 50],
  [/^(자다 깨니|아침이라|한낮이 되니|하루를 보내고) 배가 고파서/, (v, r, m) => {
    const [from, to] = { '자다 깨니': [0, 4], 아침이라: [4, 11], '한낮이 되니': [11, 16], '하루를 보내고': [16, 24] }[m[1]];
    return r.hunger >= 40 && r.goods.food > 0 && v.hour >= from && v.hour < to;
  }],
  [/^집에 음식이 다 떨어져서/, (v, r) => r.goods.food === 0],
  [/^집에 음식이 (\d+)개뿐/, (v, r, m) => r.goods.food === Number(m[1])],
  [/^음식을 넉넉히 사 두려고/, (v, r) => r.goods.food >= 3],
  [/^밤이 깊어서/, (v) => v.hour >= 20 || v.hour < 4],
  [/^아직 이른 새벽이라/, (v) => v.hour >= 4 && v.hour < 8],
  [/^아직 피곤이 덜 풀려서/, (v, r) => r.fatigue > 0],
  [/^너무 지쳐서/, (v, r) => r.fatigue >= 90],
  [/^오늘 할 일을 마쳐서/, (v, r) => r.workedToday >= r.workHours],
  [/^일할 시간이 지나서/, (v, r) => v.hour >= 17 && r.workedToday > 0],
  [/^하루가 저물어서/, (v, r) => v.hour >= 17 && r.workedToday === 0],
  [/^아침을 느긋하게/, (v) => v.hour < 12],
  [/^딱히 급한 일이 없어서/, (v, r) => !(r.hunger >= 50 && r.goods.food === 0) && !(r.dayOff && r.money >= r.comfort && r.workedToday === 0 && v.hour > r.wake && v.hour < 17)],
  [/^사람들 얼굴이 보고 싶어서/, (v, r) => r.outing],
  [/^잔치를 여는 날이라서/, (v, r) => v.feast.host === r.id && v.feast.day === v.day],
  [/^(.+)의 잔치에 초대받아서/, (v, r, m) => v.residents[v.feast.host].name === m[1] && v.feast.day === v.day && !v.feast.skip.includes(r.id)],
  [/^오늘 잔치에 쓸 돈을 아끼려고/, (v, r) => r.job === 'cook' && v.feast.host === r.id && v.feast.day === v.day],
  [/^앙숙 (.+)의 잔치에 가기 싫어서/, (v, r, m) => v.residents[v.feast.host].name === m[1] && v.feast.day === v.day && bondOf(v, r.id, v.feast.host).score < 0],
  [/^빌려준 돈을 아직 못 받아서/, (v, r) => v.debts.some((d) => d.from === r.id && d.to === r.task.with && d.late > 0)],
  [/^빌린 돈을 재촉받아서/, (v, r) => v.debts.some((d) => d.to === r.id && d.from === r.task.with && d.late > 0)],
  [/^지난 일이 아직 풀리지 않아서/, (v, r) => bondOf(v, r.id, r.task.with).stage === 'foe'],
  [/^(.+)[이가] 훨씬 부유한 게 샘나서/, (v, r, m) => v.residents[r.task.with].name === m[1] && v.residents[r.task.with].money > r.money * 2],
  [/^(.+)[이가] 샘내는 말에 발끈해서/, (v, r, m) => v.residents[r.task.with].name === m[1] && r.money > v.residents[r.task.with].money * 2],
  [/^둘 다 (곡식|장작|음식)[을를] 파는 경쟁자라서/, (v, r, m) => [r, v.residents[r.task.with]].every((o) => WORKPLACE[o.job] === { 곡식: 'field', 장작: 'forest', 음식: 'kitchen' }[m[1]])],
  [/^(.+)[과와] 다툰 일을 풀고 싶어서/, (v, r, m) => v.residents[r.task.with].name === m[1] && bondOf(v, r.id, r.task.with).madeUp === v.day],
  [/^재료값을 빼면 남는 게 너무 적어서/, (v, r) => r.job === 'cook' && 2 * sellPrice(v, 'food') - 2 * buyPrice(v, 'grain') - buyPrice(v, 'wood') < v.config.cookMinGain],
  [/^(.+)[을를] 만나서/, (v, r, m) => {
    const friend = v.residents.find((o) => o.name === m[1]);
    return friend.alive && friend.place === 'market' && friend.task.kind === 'chat' && friend.task.with === r.id && r.task.with === friend.id;
  }],
];
const WORKPLACE = { farmer: 'field', woodcutter: 'forest', cook: 'kitchen' };
const GOING = { home: '집에', market: '시장에', field: '밭에', forest: '숲에', kitchen: '부엌에' };
// 하는 일을 말하는 문장이 실제 행동, 장소와 맞는지
const DOING = {
  walk: (r) => r.task.to !== r.place && r.task.doing === `${GOING[r.task.to]} 가는 중`,
  sleep: (r) => r.place === 'home' && r.task.doing === '자는 중',
  eat: (r) => r.place === 'home' && r.task.doing === '밥을 먹는 중',
  rest: (r) => r.place === 'home' && r.task.doing === '집에서 쉬는 중',
  work: (r) => r.place === WORKPLACE[r.job] && /(밭|숲|부엌)에서/.test(r.task.doing),
  trade: (r) => r.place === 'market' && /장을 보는|흥정하는/.test(r.task.doing),
  stroll: (r) => r.place === 'market' && /장터를 거니는/.test(r.task.doing),
  feast: (r) => r.place === 'market' && /잔치 음식을 먹는/.test(r.task.doing),
  quarrel: (r, v) => r.place === 'market' && /말다툼하는/.test(r.task.doing) && v.residents[r.task.with].task.with === r.id,
  makeup: (r, v) => r.place === 'market' && /화해하는/.test(r.task.doing) && v.residents[r.task.with].task.with === r.id,
  chat: (r) => r.place === 'market' && /장터에서 이야기하는/.test(r.task.doing),
};
const good = (word) => ({ 곡식: 'grain', 장작: 'wood', 음식: 'food' })[word];

test('주민이 말하는 이유는 사실이다', () => {
  const villages = [...SEEDS.map((seed) => [seed, {}]), [1, { grainPerHour: 0 }], [2, { woodPerHour: 0 }]];
  for (const [seed, overrides] of villages) {
    const v = createVillage(seed, overrides);
    for (let h = 0; h < HOURS_PER_YEAR / 4; h++) {
      // 결정은 시각과 시장이 바뀐 뒤 내려지므로, step 직후의 상태가 곧 결정할 때의 상태다
      step(v);
      for (const r of v.residents) {
        if (!r.alive) continue;
        const rule = TRUE_WHEN.find(([pattern]) => pattern.test(r.task.why));
        assert.ok(rule, `확인할 방법이 없는 이유: ${explain(r)}`);
        assert.ok(rule[1](v, r, r.task.why.match(rule[0])), `시드 ${seed}, ${v.day}일 ${v.hour}시, ${r.name}: "${explain(r)}"은 사실이 아니다`);
        assert.ok(DOING[r.task.kind](r, v), `${explain(r)}: 실제로는 ${r.place}에서 ${r.task.kind}`);
      }
    }
  }
});

test('배고픈데 돈이 모자라면 가진 것을 팔러 간다', () => {
  const v = createVillage(1);
  const r = v.residents[0];
  Object.assign(r, { job: 'woodcutter', place: 'forest', money: 5, hunger: 80, goods: { grain: 0, wood: 5, food: 0 }, task: { kind: 'work' } });
  const next = decide(v, r);
  assert.deepEqual([next.to, next.why], ['market', '음식 살 돈을 마련하려고']);
});

test('요리사도 쉬는 날에는 재료를 사지 않는다', () => {
  for (const dayOff of [true, false]) {
    const v = createVillage(1);
    const r = v.residents[0];
    Object.assign(r, { job: 'cook', place: 'market', money: 900, comfort: 300, dayOff, goods: { grain: 0, wood: 0, food: 0 }, task: { kind: 'trade' } });
    step(v);
    assert.equal(r.goods.grain === 0, dayOff);
  }
});

test('요리 한 번에 곡식 2개와 장작 1개를 써서 음식 2개를 만든다', () => {
  const v = createVillage(1, { cookPerHour: 1000 });
  const r = v.residents[0];
  const why = '시험';
  Object.assign(r, { job: 'cook', place: 'kitchen', progress: 0, goods: { grain: 5, wood: 5, food: 0 }, task: { kind: 'work', why, doing: why } });
  r.talent.cook = 100;
  step(v);
  assert.deepEqual(r.goods, { grain: 3, wood: 4, food: 2 });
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

test('일부 수치만 바꿔도 나머지는 기본값을 쓰고, 정수가 아닌 시드는 거절한다', () => {
  const v = createVillage(1, { goods: { food: { start: 10 } } });
  assert.equal(v.market.stock.food, 10);
  assert.equal(v.config.goods.food.base, DEFAULT_CONFIG.goods.food.base);
  for (const bad of [1.5, NaN, null, 'abc']) assert.throws(() => createVillage(bad), TypeError);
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

/** 마을을 돌리며 소식을 빠짐없이 모은다 */
function historyOf(v, hours, look = () => {}) {
  const seen = new Set(v.events);
  for (let h = 0; h < hours; h++) {
    look(v);
    step(v);
    for (const e of v.events) seen.add(e);
  }
  return [...seen];
}

test('마을마다 친구, 다툼, 빚, 잔치, 이룬 꿈이 생기고 직업은 드물게 바뀐다', () => {
  let changes = 0;
  for (const seed of SEEDS) {
    const v = createVillage(seed);
    let jobs = v.residents.map((r) => r.job);
    const events = historyOf(v, HOURS_PER_YEAR, () => {
      const now = v.residents.map((r) => r.job);
      changes += now.filter((job, i) => job !== jobs[i]).length;
      jobs = now;
    });
    for (const kind of ['friend', 'quarrel', 'debt', 'feast', 'dream']) assert.ok(events.some((e) => e.kind === kind && e.day > 1), `시드 ${seed}: ${kind} 소식이 없다`);
    const stages = Object.values(v.bonds).map((b) => b.stage);
    assert.ok(stages.includes('plain') && new Set(stages).size >= 2, `시드 ${seed}: 모두가 같은 사이다`);
  }
  assert.ok(changes / SEEDS.length < 40, `한 해 평균 ${changes / SEEDS.length}번 직업을 바꾼다`);
});

test('같은 일을 두 번 명인으로 이루지 않고, 이미 이룬 꿈을 꾸지 않는다', () => {
  for (const seed of SEEDS.slice(0, 15)) {
    const v = createVillage(seed);
    const was = v.residents.map((r) => r.dreamsDone);
    const masters = new Set();
    const events = historyOf(v, HOURS_PER_YEAR, () => v.residents.forEach((r, i) => {
      if (r.dreamsDone === was[i]) return;
      was[i] = r.dreamsDone;
      const now = { rich: r.money, friends: friendsOf(v, r).length, master: r.jobDays }[r.dream] ?? 0;
      assert.ok(now < r.dreamGoal, `시드 ${seed}, ${v.day}일 ${r.name}: ${r.dream} 꿈은 이미 이룬 것이다`);
    }));
    for (const e of events.filter((one) => /명인이 되었/.test(one.text))) {
      const key = e.text.replace(/\d+일/, '');
      assert.ok(!masters.has(key) || v.residents[e.who].dreamed.master > 1, e.text);
      masters.add(key);
    }
  }
});

test('잔치 이야기는 사실이다: 안 왔다는 앙숙은 장터에 없었고, 먹는다는 사람은 정말 먹는다', () => {
  let absent = 0;
  for (const seed of SEEDS) {
    const v = createVillage(seed);
    let present = new Set();
    let eating = [];
    let ate = 0;
    historyOf(v, HOURS_PER_YEAR, () => {
      for (const e of v.events.slice(-4)) {
        if (e.day === v.day && e.hour === v.hour && /손님 \d+명이 모였/.test(e.text)) assert.ok(ate > 0, `시드 ${seed}, ${v.day}일: 음식 없는 잔치를 치렀다고 한다`);
      }
      ate = v.feast?.ate.length ?? 0;
      if (v.hour === 17) present = new Set();
      if (v.hour === 17 || v.hour === 18) for (const r of v.residents) if (r.place === 'market') present.add(r.name);
      for (const [id, meals] of eating) assert.ok(v.residents[id].ateToday > meals, `시드 ${seed}, ${v.day}일: 먹는다고 했지만 먹지 못했다`);
      eating = v.residents.filter((r) => r.task.kind === 'feast').map((r) => [r.id, r.ateToday]);
      for (const r of v.residents) {
        if (/잔치 음식|배가 터질/.test(r.task.say ?? '')) assert.ok(v.feast.ate.includes(r.id), `시드 ${seed}, ${v.day}일 ${r.name}: 먹지도 않고 ${r.task.say}`);
      }
      for (const e of v.events.slice(-4)) {
        const m = e.day === v.day && e.hour === v.hour && e.text.match(/앙숙인 (.+)[은는] 끝내/);
        if (!m) continue;
        absent++;
        assert.ok(!present.has(m[1]), `시드 ${seed}, ${v.day}일: ${e.text}`);
      }
    });
  }
  assert.ok(absent > 3, `${absent}번만 확인했다`);
});

test('첫 엿새 동안에도 시드 30개 모두 결말이 궁금한 일이 있다', () => {
  for (const seed of SEEDS) {
    const v = createVillage(seed);
    for (let h = 0; h < 24 * 6; h++) {
      const before = JSON.stringify(v);
      assert.ok(openQuestions(v).length > 0, `시드 ${seed}, ${v.day}일 ${v.hour}시`);
      assert.equal(JSON.stringify(v), before, '질문을 고르다 마을을 바꾸었다');
      step(v);
    }
  }
});

test('빌린 돈은 약속한 날 정확히 그만큼 돌아가고, 못 갚으면 사이가 나빠진다', () => {
  for (const [money, paid] of [[500, true], [50, false]]) {
    const v = createVillage(1);
    const [from, to] = v.residents;
    Object.assign(from, { nature: 'proud', task: { kind: 'sleep' }, place: 'home', fatigue: 90 });
    Object.assign(to, { money, task: { kind: 'sleep' }, place: 'home', fatigue: 90 });
    v.hour = v.config.newsHour - 1;
    v.debts = [{ from: 0, to: 1, amount: 70, due: v.day, late: 0 }];
    const had = from.money;
    const { score } = bondOf(v, 0, 1);
    step(v);
    assert.equal(from.money, paid ? had + 70 : had);
    assert.equal(to.money, paid ? money - 70 : money);
    assert.equal(v.debts.length, paid ? 0 : 1);
    assert.equal(bondOf(v, 0, 1).score > score, paid);
  }
});

test('먹을 길 없는 이웃에게는 음식이 넉넉한 사람이 제 몫에서 한 끼를 나눈다', () => {
  for (const stage of ['plain', 'foe']) {
    const v = createVillage(1);
    for (const r of v.residents) Object.assign(r, { task: { kind: 'sleep' }, place: 'home', fatigue: 90, hunger: 10, goods: { grain: 0, wood: 0, food: 0 } });
    const [giver, poor] = v.residents;
    giver.goods.food = 5;
    Object.assign(poor, { money: 0, hunger: 70 });
    Object.assign(bondOf(v, 0, 1), { stage, score: stage === 'foe' ? -80 : 0 });
    v.hour = v.config.shareHours[1] - 1;
    step(v);
    assert.deepEqual([giver.goods.food, poor.goods.food], stage === 'foe' ? [5, 0] : [4, 1]);
  }
});

test('잔치 음식값은 잔치를 연 사람이 모두 낸다', () => {
  let feasts = 0;
  for (const seed of SEEDS.slice(0, 10)) {
    const v = createVillage(seed, { lendMoney: 1e9 }); // 같은 시각에 오간 빌린 돈과 섞이지 않게
    for (let h = 0; h < HOURS_PER_YEAR / 4; h++) {
      const before = v.residents.map((r) => ({ money: r.money, food: r.goods.food, kind: r.task.kind }));
      const host = v.feast?.host;
      step(v);
      if (!before.some((r) => r.kind === 'feast')) continue;
      feasts++;
      assert.ok(v.residents[host].money < before[host].money);
      v.residents.forEach((r, i) => {
        if (before[i].kind === 'feast' && i !== host) assert.deepEqual([r.money, r.goods.food], [before[i].money, before[i].food]);
      });
    }
  }
  assert.ok(feasts > 5);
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
