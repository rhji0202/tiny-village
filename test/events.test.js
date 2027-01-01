// docs/PRODUCT.md "다음 단계" 2번: 흉년, 전염병, 떠돌이 상인을 넣고 마을이 회복하는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage, run, step, totalMoney } from '../src/sim/village.js';
import { decide, wantsGrain } from '../src/sim/decide.js';
import { browse, eventsMorning, nurse, openBarn, trouble } from '../src/sim/events.js';
import { ageOf, bondOf } from '../src/sim/bonds.js';
import { openQuestions } from '../src/sim/questions.js';
import { priceAt, sellPrice } from '../src/sim/market.js';
import { HOURS_PER_YEAR } from '../src/sim/config.js';
import { checkReasons } from './reasons.js';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const living = (v) => v.residents.filter((r) => r.alive);
/** 첫 어려움을 정해 두고 연다. 나머지는 모두 기본 설정이다 */
function villageWith(kind, seed, overrides = {}) {
  const v = createVillage(seed, overrides);
  v.next = { ...v.next, famine: 1e9, plague: 1e9, [kind]: 20 };
  return v;
}
function newsOf(v, hours, look = () => {}) {
  const seen = new Set(v.events);
  for (let h = 0; h < hours; h++) {
    step(v);
    look(v);
    for (const e of v.events) seen.add(e);
  }
  return [...seen];
}

test('첫 닷새 안에 상인이 오고, 첫 두 달 안에 흉년이나 돌림병이 닥친다', () => {
  const kinds = new Set();
  for (const seed of SEEDS) {
    const v = createVillage(seed);
    const news = newsOf(v, 24 * 60);
    assert.ok(news.some((e) => e.kind === 'trader' && e.day <= 9), `시드 ${seed}: 상인이 오지 않았다`);
    assert.ok(v.trials.length > 0, `시드 ${seed}: 아무 일도 없었다`);
    kinds.add(v.trials[0].kind);
  }
  assert.equal(kinds.size, 2);
});

test('흉년: 거두는 곡식이 줄고 값이 뛰지만, 아무도 굶어 죽지 않고 값이 제자리로 돌아온다', () => {
  let jumped = 0;
  for (const seed of SEEDS) {
    const v = villageWith('famine', seed);
    const calm = [];
    const news = newsOf(v, 24 * 150, () => {
      if (v.day < 20) calm.push(sellPrice(v, 'grain'));
      checkReasons(v);
    });
    const [t] = v.trials;
    assert.ok(t.recovered && t.recovered - t.until <= 60, `시드 ${seed}: 회복하지 못했다`);
    if (t.peak >= 1.5 * (calm.reduce((a, b) => a + b, 0) / calm.length)) jumped++;
    assert.deepEqual(v.residents.filter((r) => r.cause === 'hunger'), [], `시드 ${seed}: 굶어 죽은 주민`);
    assert.equal(t.dead, 0);
    for (const word of ['시들고', '흉년이 들었습니다', '다시 여물기', '이겨 냈습니다']) assert.ok(news.some((e) => e.kind === 'famine' && e.text.includes(word)), `시드 ${seed}: '${word}' 소식이 없다`);
  }
  assert.ok(jumped >= 24, `곡식값이 크게 뛴 흉년이 30번 가운데 ${jumped}번뿐이다`);
});

test('흉년은 진짜다: 거두는 것이 없고 곳간도 비어 있으면 주민이 굶어 죽고, 그 수를 센다', () => {
  for (const seed of SEEDS.slice(0, 5)) {
    const v = villageWith('famine', seed, { famineHarvest: 0, famineDays: [90, 90], barn: { start: 0, cap: 0 } });
    run(v, 24 * 120);
    const starved = v.residents.filter((r) => r.cause === 'hunger').length;
    assert.ok(starved > 0, `시드 ${seed}`);
    assert.equal(v.trials[0].dead, starved);
  }
});

test('흉년에는 같은 시간을 일해도 정해진 만큼만 거둔다', () => {
  const reap = (famine) => {
    const v = villageWith('famine', 1);
    if (famine) v.trials.push({ kind: 'famine', from: 1, start: 1, until: 30, recovered: null, folk: 10, peak: 0, sick: [], helped: [], dead: 0 });
    const r = v.residents[0];
    Object.assign(r, { job: 'farmer', place: 'field', progress: 0, goods: { grain: 0, wood: 0, food: 0 }, task: { kind: 'work', why: '시험', doing: '시험' } });
    r.talent.farmer = 100;
    step(v);
    return r.goods.grain * 1000 + r.progress;
  };
  const { grainPerHour, famineHarvest } = createVillage(1).config;
  assert.deepEqual([reap(false), reap(true)], [grainPerHour, (grainPerHour * famineHarvest) / 100]);
});

test('식구가 곡식을 하나씩만 가졌어도 모아서 죽을 쑤고, 하나만 모자라면 그 하나를 산다', () => {
  const v = createVillage(1);
  const [, , a, b] = v.residents; // 부부
  for (const r of v.residents) Object.assign(r, { task: { kind: 'rest', why: '', doing: '' }, place: 'home', money: 0, hunger: 80, goods: { grain: 0, wood: 0, food: 0 } });
  v.hour = 12;
  a.goods.grain = b.goods.grain = 1;
  assert.ok(decide(v, a).porridge);
  a.task = decide(v, a);
  step(v);
  assert.deepEqual([a.goods.grain + b.goods.grain, a.ateToday], [0, 1]);
  a.goods.grain = 1;
  a.money = sellPrice(v, 'grain') + 2;
  assert.ok(wantsGrain(v, a));
  // 장터에서 가진 하나를 먼저 팔아 버리지 않는다
  Object.assign(a, { job: 'woodcutter', place: 'market', task: { kind: 'trade', why: '시험', doing: '시험' } });
  Object.assign(v.market.stock, { food: 0, grain: 50 });
  a.money = sellPrice(v, 'grain') + 2;
  step(v);
  assert.ok(a.goods.grain >= 2);
  Object.assign(a, { goods: { grain: 0, wood: 0, food: 0 }, money: 20 });
  assert.ok(!wantsGrain(v, a));
});

test('곳간의 곡식은 농부가 낸 만큼만 쌓이고, 흉년에 먹을 것도 돈도 없는 집에만 나간다', () => {
  const v = villageWith('famine', 1);
  const all = () => living(v).reduce((sum, r) => sum + r.goods.grain, v.barn);
  for (const r of v.residents) Object.assign(r, { money: 500, goods: { grain: 0, wood: 0, food: 0 } });
  const farmer = living(v).find((r) => r.job === 'farmer');
  farmer.goods.grain = 10;
  const before = all();
  eventsMorning(v);
  assert.deepEqual([farmer.goods.grain, all()], [9, before]);
  openBarn(v);
  assert.equal(farmer.goods.grain, 9, '흉년이 아닌데 곳간을 열었다');
  v.day = 20;
  eventsMorning(v);
  v.day = v.trials[0].start;
  farmer.goods.grain = 0;
  const poor = v.residents[0]; // 혼자 산다
  poor.money = 0;
  const stored = v.barn;
  openBarn(v);
  assert.deepEqual([poor.goods.grain, v.barn], [v.config.porridgeGrain, stored - v.config.porridgeGrain]);
});

test('돌림병: 사람에게서 사람으로 옮고, 모두 낫거나 떠난 뒤에 물러간다', () => {
  let [spread, small] = [0, 0];
  for (const seed of SEEDS) {
    const v = villageWith('plague', seed);
    let most = 0;
    newsOf(v, 24 * 90, () => {
      checkReasons(v);
      const ill = living(v).filter((r) => r.ill?.plague);
      most = Math.max(most, ill.length);
      for (const r of ill) assert.ok(!['work', 'stroll', 'chat', 'quarrel', 'play', 'feast', 'wed', 'browse'].includes(r.task.kind), `시드 ${seed}, ${v.day}일: 앓는 ${r.name}이(가) ${r.task.doing}`);
    });
    const [t] = v.trials;
    assert.ok(t.recovered, `시드 ${seed}: 돌림병이 끝나지 않는다`);
    assert.ok(most > 0 && !living(v).some((r) => r.ill?.plague));
    assert.equal(new Set(t.sick).size, t.sick.length, '같은 사람이 두 번 걸렸다');
    const lost = v.residents.filter((r) => r.cause === 'plague');
    assert.equal(lost.length, t.dead);
    for (const r of lost) assert.ok(ageOf(v, r) >= 60, `${r.name}이(가) ${ageOf(v, r)}살에 떠났다`);
    if (t.sick.length > 4) spread++;
    if (t.sick.length < t.folk) small++;
  }
  assert.ok(spread >= 10 && small >= 10, `널리 번진 것 ${spread}번, 모두에게는 번지지 않은 것 ${small}번`);
});

test('옮을 길이 없으면 돌림병은 처음 앓은 두 사람에서 그친다', () => {
  const v = villageWith('plague', 3, { plagueAtHome: 0, plagueByTalk: 0, plagueByAir: 0 });
  run(v, 24 * 40);
  assert.equal(v.trials[0].sick.length, 2);
  assert.ok(v.trials[0].recovered);
});

test('한집에 살지 않아도, 앓아눕기 직전에 만난 사람에게서 옮는다', () => {
  let more = 0;
  for (const seed of SEEDS) {
    const v = villageWith('plague', seed, { plagueAtHome: 0, plagueByTalk: 100, plagueByAir: 0 });
    run(v, 24 * 50);
    if (v.trials[0].sick.length > 2) more++;
  }
  assert.ok(more >= 10, `30번 가운데 ${more}번만 번졌다`);
});

test('이미 답이 나온 일은 더 묻지 않고, 간직한 물건은 물려받아도 겹치거나 넘치지 않는다', () => {
  const v = createVillage(1);
  for (let h = 0; h < HOURS_PER_YEAR * 20; h++) {
    step(v);
    const t = trouble(v);
    const asked = openQuestions(v).map((q) => q.text).join('\n');
    if (t?.kind === 'plague') assert.equal(openQuestions(v).filter((q) => q.who === openQuestions(v)[0].who && ['ill', 'plague'].includes(q.kind)).length, 1, '같은 것을 두 번 묻는다');
    const where = `${v.day}일 ${v.hour}시`;
    if (t?.kind === 'plague' && t.sick.length >= t.folk * v.config.plagueGuess) assert.doesNotMatch(asked, /명에게까지 번질까요/, where);
    if (t?.kind === 'famine' && t.peak >= v.config.famineGuess) assert.doesNotMatch(asked, /냥까지 (곡식값이 )?오를까요/, where);
    if (v.trader?.left === 0) assert.doesNotMatch(asked, /누가 사게/, where);
    for (const r of v.residents) {
      assert.ok(r.keepsakes.length <= v.config.keepsakeLimit, where);
      assert.equal(new Set(r.keepsakes.map((k) => k.name)).size, r.keepsakes.length, where);
    }
  }
});

test('약초를 사면 값만큼 내고, 앓던 식구는 이튿날 반드시 일어난다', () => {
  const v = villageWith('plague', 1, { illDeathBase: 100 }); // 약초가 없으면 예순이 넘은 사람은 반드시 떠난다
  v.day = v.next.trader = 20;
  eventsMorning(v);
  const [old, wife] = [v.residents[2], v.residents[3]];
  for (const r of v.residents) r.ill = null;
  old.ill = { from: 20, until: 26, plague: true, herb: false };
  wife.money = 300;
  const before = [totalMoney(v), v.trader.money];
  browse(v, wife);
  assert.deepEqual([wife.money, v.trader.money - before[1], totalMoney(v)], [300 - v.config.herbPrice, v.config.herbPrice, before[0]]);
  assert.ok(old.ill.herb);
  v.hour = 8;
  v.day = 21;
  step(v);
  assert.ok(old.alive && !old.ill);
});

test('어른이 모두 앓아누운 집에는 이웃이 제 몫의 음식을 가져다주고, 앙숙이 찾아오면 화해한다', () => {
  for (const stage of ['plain', 'foe']) {
    const v = villageWith('plague', 1, { nurseFoe: 100 });
    v.day = 20;
    eventsMorning(v);
    for (const r of v.residents) Object.assign(r, { ill: null, goods: { grain: 0, wood: 0, food: 0 } });
    const [sick, , , , giver] = v.residents; // sick은 혼자 산다
    sick.ill = { from: 20, until: 25, plague: true, herb: false };
    giver.goods.food = 5;
    Object.assign(bondOf(v, sick.id, giver.id), { stage, score: stage === 'foe' ? -80 : 0 });
    nurse(v);
    assert.deepEqual([giver.goods.food, sick.goods.food], [4, 1]);
    assert.equal(bondOf(v, sick.id, giver.id).stage, 'plain');
    assert.equal(/화해/.test(v.events.at(-1).text), stage === 'foe');
  }
});

test('혼례 날 신랑이나 신부가 앓으면 혼례를 미루고, 나은 뒤에 올린다', () => {
  const v = villageWith('plague', 1, { plagueAtHome: 0, plagueByTalk: 0, plagueByAir: 0 });
  const [a, b] = [v.residents[0], v.residents[1]];
  v.day = 20;
  eventsMorning(v);
  for (const r of v.residents) r.ill = null;
  a.ill = { from: 20, until: 23, plague: true, herb: false };
  v.wedding = { pair: [a.id, b.id], day: 20 };
  v.hour = 8;
  step(v);
  assert.equal(v.wedding.day, 24);
  run(v, 24 * 4 + 10);
  assert.equal(a.spouse, b.id);
});

test('상인은 빈 지갑으로 와서 번 돈을 모두 마을에 쓰고 떠난다. 시장 금고도 새지 않는다', () => {
  let [visits, gifts] = [0, 0];
  for (const seed of SEEDS.slice(0, 10)) {
    const v = createVillage(seed);
    const money = totalMoney(v);
    // 시장 금고의 돈은 재고만으로 정해진다. 상인 때문에 어긋나면 금고나 주민 쪽으로 돈이 조금씩 샌다
    const vault = () => Object.keys(v.market.stock).reduce((sum, good) => {
      for (let s = 0; s < v.market.stock[good]; s++) sum += priceAt(v.config, good, s);
      return sum;
    }, v.market.money);
    const start = vault();
    let here = null;
    newsOf(v, HOURS_PER_YEAR, () => {
      if (v.trader && !here) {
        visits++;
        assert.ok(v.trader.money >= 0);
      }
      if (!v.trader && here) {
        assert.equal(vault(), start, `시드 ${seed}, ${v.day}일: 상인이 떠난 뒤 시장 금고가 어긋났다`);
        gifts += here.seen.length ? v.config.keepsakeCount - here.left : 0;
      }
      here = v.trader && { ...v.trader };
      assert.equal(totalMoney(v), money, `시드 ${seed}, ${v.day}일 ${v.hour}시`);
    });
    const owned = v.residents.flatMap((r) => r.keepsakes);
    for (const k of owned) assert.ok(v.config.keepsakes.includes(k.name) && v.residents[k.from]);
  }
  assert.ok(visits > 50 && gifts > 50, `상인 ${visits}번, 팔린 물건 ${gifts}개`);
});

test('상인이 와 있거나 어려움을 겪는 중에 저장했다가 이어서 돌려도 같은 역사가 된다', () => {
  for (const [seed, ready] of [[2, (v) => v.trader], [2, (v) => trouble(v)], [1, (v) => trouble(v)]]) {
    const v = createVillage(seed);
    while (!ready(v)) step(v);
    const copy = JSON.parse(JSON.stringify(v));
    assert.equal(JSON.stringify(run(copy, 24 * 90)), JSON.stringify(run(v, 24 * 90)));
  }
});

test('사건이 오기 전까지의 역사는 사건이 없는 마을과 같다', () => {
  for (const seed of SEEDS.slice(0, 5)) {
    const [v, calm] = [createVillage(seed), createVillage(seed)];
    calm.next = { ...calm.next, trader: 1e9, famine: 1e9, plague: 1e9 };
    while (!v.trader) {
      assert.equal(JSON.stringify({ ...v, next: 0 }), JSON.stringify({ ...calm, next: 0 }));
      step(v);
      step(calm);
    }
  }
});

test('같은 두 사람의 말다툼은 넉 달에 한 번만 소식이 되어 큰일을 묻지 않는다', () => {
  for (const seed of SEEDS.slice(0, 5)) {
    const last = {};
    for (const e of newsOf(createVillage(seed), HOURS_PER_YEAR).filter((one) => /말다툼했습니다/.test(one.text))) {
      const pair = [e.who, e.other].sort().join('-');
      assert.ok(!(pair in last) || e.day - last[pair] >= 120, `시드 ${seed}, ${e.day}일: ${e.text}`);
      last[pair] = e.day;
    }
  }
});
